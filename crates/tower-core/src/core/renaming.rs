//! What the language server does for the editor beyond looking (spec 0045): what could stand
//! at the cursor, and renaming something in the whole project. Only files of a project.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use super::Core;
use crate::editing::rename::{Plan, RenamedFolder};
use crate::editing::{Editing, RenameError, RenamePreview};
use crate::language_servers::editing::{
    CodeCompletionInfo, CodeCompletions, CodeName, CodeProblem,
};
use crate::language_servers::{ClientError, Code, CodeSupport};

/// The rename that was looked at last, and the one that can be undone.
#[derive(Debug, Default)]
pub(super) struct Renames(Mutex<RenameState>);

#[derive(Debug, Default)]
struct RenameState {
    count: u32,
    planned: Option<(u32, Plan)>,
    done: Option<Plan>,
}

/// Nobody can say what the name is or where else it stands.
const UNKNOWN: RenameError = RenameError::NotPossible { reason: None };

fn refusal(error: ClientError) -> RenameError {
    match error {
        ClientError::Refused(reason) => RenameError::NotPossible {
            reason: Some(reason),
        },
        ClientError::Gone | ClientError::Late | ClientError::Changed => RenameError::NoAnswer,
    }
}

impl Core {
    /// The project of a file the editor may write.
    fn project_of_editable(&self, path: &str) -> Option<(PathBuf, PathBuf)> {
        let path = self.editable(Path::new(path))?;
        Some((self.project_root_of(&path)?, path))
    }

    /// Asks the language server about a file as it stands in the editor.
    fn with_code<T>(&self, path: &str, text: &str, ask: impl FnOnce(&Code) -> T) -> Option<T> {
        let (root, path) = self.project_of_editable(path)?;
        Some(ask(&Code {
            root: &root,
            path: &path,
            text,
        }))
    }

    /// What could stand at a place of a file, whose text is `text`, saved or not. Empty
    /// without a language server.
    pub fn code_completions(
        &self,
        path: &str,
        text: &str,
        line: u32,
        column: u32,
    ) -> CodeCompletions {
        self.with_code(path, text, |code| {
            self.language_servers.completions(code, line, column)
        })
        .unwrap_or_default()
    }

    pub fn code_completion_info(&self, path: &str, raw: &str) -> CodeCompletionInfo {
        self.project_of_editable(path)
            .map_or_default(|(root, path)| self.language_servers.completion_info(&root, &path, raw))
    }

    /// What is wrong in a file, whose text is `text`, saved or not. `None` if nobody can say.
    pub fn code_problems(&self, path: &str, text: &str) -> Option<Vec<CodeProblem>> {
        self.with_code(path, text, |code| self.language_servers.problems(code))
            .flatten()
    }

    /// Whether a language server can say something about a file, and why not.
    pub fn code_support(&self, path: &str) -> CodeSupport {
        let path = Path::new(path);
        let root = self.project_root_of(path);
        self.language_servers.support(root.as_deref(), path)
    }

    /// The name at a place, or `None` if none can be renamed there.
    ///
    /// # Errors
    ///
    /// Fails if no language server answers.
    pub fn code_name(
        &self,
        path: &str,
        text: &str,
        line: u32,
        column: u32,
    ) -> Result<Option<CodeName>, RenameError> {
        self.with_code(path, text, |code| {
            self.language_servers.name_at(code, line, column)
        })
        .unwrap_or(Ok(None))
        .map_err(refusal)
    }

    /// Works out what renaming the name at a place changes, in the files as they are on the
    /// disk. Nothing is written until [`Core::rename_code`].
    ///
    /// # Errors
    ///
    /// Fails if the name cannot be that, or if one of the files cannot be changed.
    pub fn preview_rename(
        &self,
        path: &str,
        line: u32,
        column: u32,
        new_name: &str,
    ) -> Result<RenamePreview, RenameError> {
        let editing = self.for_renaming()?;
        let (root, path) = self.project_of_editable(path).ok_or(UNKNOWN)?;
        editing.settle(&path)?;
        let text = self
            .file_system
            .read_text(&path)
            .ok()
            .flatten()
            .ok_or(UNKNOWN)?;
        let code = Code {
            root: &root,
            path: &path,
            text: &text,
        };
        let old = self
            .language_servers
            .name_at(&code, line, column)
            .map_err(refusal)?
            .ok_or(UNKNOWN)?;
        let new_name = with_sign(&old.name, new_name);
        let change = self
            .language_servers
            .rename(&code, line, column, &new_name)
            .map_err(refusal)?;
        if change.edits.is_empty() {
            return Err(UNKNOWN);
        }

        let (plan, files) = editing.plan_rename(&root, &change, &old.name)?;
        let folders = plan
            .folders
            .iter()
            .map(|(from, to)| RenamedFolder {
                path: from.to_string_lossy().into_owned(),
                new_path: to.to_string_lossy().into_owned(),
            })
            .collect();
        let mut state = self.renames();
        state.count += 1;
        let number = state.count;
        state.planned = Some((number, plan));
        Ok(RenamePreview {
            plan: number,
            files,
            folders,
        })
    }

    /// Carries out the rename that was looked at last.
    ///
    /// # Errors
    ///
    /// Fails if it is not the last one, or if a file changed since. Then nothing is written.
    pub fn rename_code(&self, plan: u32) -> Result<(), RenameError> {
        let editing = self.for_renaming()?;
        let planned = self.renames().planned.take();
        let (_, plan) = planned
            .filter(|(number, _)| *number == plan)
            .ok_or(UNKNOWN)?;
        editing.carry_out(&plan)?;
        self.renames().done = Some(plan);
        Ok(())
    }

    /// Undoes the last rename, if none of its files changed since.
    ///
    /// # Errors
    ///
    /// Fails if there is none, or if a file changed since. Then nothing is written.
    pub fn undo_rename(&self) -> Result<(), RenameError> {
        let editing = self.for_renaming()?;
        let done = self.renames().done.take().ok_or(UNKNOWN)?;
        editing
            .carry_out(&done.reversed())
            .inspect_err(|_| self.renames().done = Some(done))
    }

    fn for_renaming(&self) -> Result<&Editing, RenameError> {
        self.editing.as_ref().ok_or(UNKNOWN)
    }

    fn renames(&self) -> MutexGuard<'_, RenameState> {
        self.renames
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }
}

/// The new name with the `$` of a variable or the `'` of a lifetime, whether the user typed
/// it or not.
fn with_sign(old: &str, new: &str) -> String {
    let bare = new.trim().trim_start_matches(['$', '\'']);
    match old.chars().next() {
        Some(sign @ ('$' | '\'')) => format!("{sign}{bare}"),
        _ => bare.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::with_sign;

    #[test]
    fn a_variable_keeps_its_sign_and_nothing_else_gets_one() {
        assert_eq!(with_sign("$old", "new"), "$new");
        assert_eq!(with_sign("$old", " $new "), "$new");
        assert_eq!(with_sign("old", "$new"), "new");
        assert_eq!(with_sign("'a", "b"), "'b");
    }
}
