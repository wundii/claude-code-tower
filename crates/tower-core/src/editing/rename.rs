//! Renames something in all files of a project at once (spec 0045, U1 to U5): shows every
//! place before, writes only over the text the user has seen, and all files or none.

use std::collections::BTreeMap;
use std::io;
use std::ops::Range;
use std::path::{Path, PathBuf};

use serde::Serialize;
use specta::Type;

use crate::file_system::{FileSystem, Replaced};
use crate::language_servers::editing::{CodeEdit, WorkspaceChange};

/// How much of a line stands around a name in the preview.
const AROUND: usize = 80;

/// Why something was not renamed. Unless it says otherwise, no file changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RenameError {
    /// The language server says why the name cannot be that, or `None` if it says nothing.
    NotPossible { reason: Option<String> },
    /// No language server runs, or it does not answer in time.
    NoAnswer,
    /// A file outside of the project's own code would have to change.
    Foreign { path: String },
    /// A file changed since the preview, or holds something else than the language server
    /// thinks.
    Outdated { path: String },
    /// The file is open and holds something that cannot be saved, like a conflict.
    Unsaved { path: String },
    /// Claude is writing the file.
    ClaudeWrites { path: String },
    /// A file could not be written. The others are as before, except for `left`: someone
    /// changed those in the same moment.
    NotWritten { reason: String, left: Vec<String> },
}

/// What a rename changes, to look at before.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RenamePreview {
    /// Names the plan when it is carried out.
    pub plan: u32,
    pub files: Vec<RenamedFile>,
    /// Folders that get another path with all that is in them, like the one of a module.
    pub folders: Vec<RenamedFolder>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RenamedFolder {
    pub path: String,
    pub new_path: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RenamedFile {
    pub path: String,
    /// The path the file gets, if it is renamed itself.
    pub new_path: Option<String>,
    pub places: Vec<RenamedPlace>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RenamedPlace {
    /// Counted from 0.
    pub line: u32,
    pub before: String,
    pub old: String,
    pub new: String,
    pub after: String,
}

/// The new text of files, ready to be written over the old one.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Plan {
    /// Under the paths they have before a folder moves.
    pub files: Vec<PlannedFile>,
    /// Folders that get another path once the files are written.
    pub folders: Vec<(PathBuf, PathBuf)>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlannedFile {
    pub path: PathBuf,
    pub new_path: Option<PathBuf>,
    pub old: String,
    pub new: String,
}

fn named(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// Works out what a rename writes, without writing. Every place has to hold the old name:
/// else the language server knows another text than the one on the disk.
///
/// # Errors
///
/// Fails if a file lies outside of the project's own code, is gone or holds something else.
pub fn plan(
    file_system: &dyn FileSystem,
    root: &Path,
    change: &WorkspaceChange,
    old_name: &str,
) -> Result<(Plan, Vec<RenamedFile>), RenameError> {
    let bare = old_name.trim_start_matches(['$', '\'']).to_lowercase();
    let mut edits_of: BTreeMap<&Path, Vec<&CodeEdit>> = BTreeMap::new();
    for (path, edits) in &change.edits {
        edits_of.entry(path).or_default().extend(edits);
    }
    let mut plan = Plan::default();
    for (from, to) in &change.moves {
        if !file_system.is_folder(from) {
            edits_of.entry(from).or_default();
            continue;
        }
        for one in [from, to] {
            if !is_own(root, one) || leads_elsewhere(file_system, one) {
                return Err(RenameError::Foreign { path: named(one) });
            }
        }
        plan.folders.push((from.clone(), to.clone()));
    }

    let mut shown = Vec::new();
    for (path, mut edits) in edits_of {
        let new_path = change
            .moves
            .iter()
            .find(|(from, _)| from == path)
            .map(|(_, to)| to.clone());
        for one in [Some(path), new_path.as_deref()].into_iter().flatten() {
            if !is_own(root, one) || leads_elsewhere(file_system, one) {
                return Err(RenameError::Foreign { path: named(one) });
            }
        }
        let outdated = || RenameError::Outdated { path: named(path) };
        let old = file_system
            .read_text(path)
            .ok()
            .flatten()
            .ok_or_else(outdated)?;
        // Top to bottom, also within a line: the server tells them in an order of its own.
        edits.sort_by_key(|edit| (edit.range.from_line, edit.range.from_column));
        let places = edits
            .iter()
            .map(|edit| place(&old, edit))
            .collect::<Option<Vec<_>>>()
            .ok_or_else(outdated)?;
        // Another name for `self` in Rust also rewrites the calls, where it does not stand.
        let holds_name = |place: &RenamedPlace| {
            bare == "self" || place.old.is_empty() || place.old.to_lowercase().contains(&bare)
        };
        if !places.iter().all(holds_name) {
            return Err(outdated());
        }
        let new = edited(&old, &edits).ok_or_else(outdated)?;
        shown.push(RenamedFile {
            path: named(path),
            new_path: new_path.as_deref().map(named),
            places,
        });
        plan.files.push(PlannedFile {
            path: path.to_path_buf(),
            new_path,
            old,
            new,
        });
    }
    Ok((plan, shown))
}

/// Whether a link on the way leads to another place than the path says.
fn leads_elsewhere(file_system: &dyn FileSystem, path: &Path) -> bool {
    // A file that is about to be made is nowhere yet, but its folder is.
    let there = if matches!(file_system.read_text(path), Ok(None)) {
        path.parent().unwrap_or(path)
    } else {
        path
    };
    file_system
        .resolve(there)
        .is_ok_and(|resolved| resolved != there)
}

/// The text with all edits made. `None` if one lies outside of the text or two overlap.
fn edited(text: &str, edits: &[&CodeEdit]) -> Option<String> {
    let mut places = edits
        .iter()
        .map(|edit| {
            let place = edit.range.within(text)?;
            Some((place.start, place.end, edit.text.as_str()))
        })
        .collect::<Option<Vec<_>>>()?;
    places.sort_by_key(|(from, to, _)| (*from, *to));

    let mut result = String::with_capacity(text.len());
    let mut done = 0;
    for (from, to, new) in places {
        if from < done {
            return None;
        }
        result.push_str(&text[done..from]);
        result.push_str(new);
        done = to;
    }
    result.push_str(&text[done..]);
    Some(result)
}

/// A place of a rename with a little of its line around it.
fn place(text: &str, edit: &CodeEdit) -> Option<RenamedPlace> {
    let Range {
        start: from,
        end: to,
    } = edit.range.within(text)?;
    let line_start = text[..from].rfind('\n').map_or(0, |at| at + 1);
    let line_end = text[to..].find('\n').map_or(text.len(), |at| to + at);
    let before = text[line_start..from].trim_start();
    let cut = before.chars().count().saturating_sub(AROUND);
    Some(RenamedPlace {
        line: edit.range.from_line,
        before: before.chars().skip(cut).collect(),
        old: text[from..to].to_string(),
        new: edit.text.clone(),
        after: text[to..line_end].trim_end().chars().take(AROUND).collect(),
    })
}

/// Whether a file belongs to the project's own code: below its folder, not in Git's folder
/// and not in a foreign package.
fn is_own(root: &Path, path: &Path) -> bool {
    path.strip_prefix(root).is_ok_and(|inside| {
        inside.components().all(|part| {
            matches!(part, std::path::Component::Normal(name)
                if name != ".git" && name != "vendor" && name != "node_modules")
        })
    })
}

/// Writes all files of the plan, or none: what was written before something failed is put
/// back. Each file is only written over the text it had when the plan was made.
///
/// # Errors
///
/// Fails if a file holds another text by now, or cannot be written.
pub fn carry_out(file_system: &dyn FileSystem, plan: &Plan) -> Result<(), RenameError> {
    for file in &plan.files {
        let there = file_system.read_text(&file.path).ok().flatten();
        let taken = file
            .new_path
            .as_ref()
            .is_some_and(|path| is_taken(file_system, path));
        if there.as_deref() != Some(file.old.as_str()) || taken {
            return Err(RenameError::Outdated {
                path: named(&file.path),
            });
        }
    }
    for (from, to) in &plan.folders {
        if !file_system.is_folder(from) || is_taken(file_system, to) {
            return Err(RenameError::Outdated { path: named(from) });
        }
    }

    for (done, file) in plan.files.iter().enumerate() {
        let Err(failure) = write(file_system, file) else {
            continue;
        };
        let left: Vec<String> = put_all_back(file_system, &plan.files[..done])
            .chain(failure.left)
            .collect();
        return Err(match failure.error {
            None if left.is_empty() => RenameError::Outdated {
                path: named(&file.path),
            },
            error => RenameError::NotWritten {
                reason: error.map_or_else(String::new, |error| error.to_string()),
                left,
            },
        });
    }

    for (done, (from, to)) in plan.folders.iter().enumerate() {
        let Err(error) = file_system.move_file(from, to) else {
            continue;
        };
        // The folders first: the files are put back where they were.
        let folders = plan.folders[..done]
            .iter()
            .filter(|(from, to)| file_system.move_file(to, from).is_err())
            .map(|(_, to)| named(to));
        let left = folders.collect::<Vec<_>>();
        let left = left
            .into_iter()
            .chain(put_all_back(file_system, &plan.files))
            .collect();
        return Err(RenameError::NotWritten {
            reason: error.to_string(),
            left,
        });
    }
    Ok(())
}

/// Whether something is at the path already.
fn is_taken(file_system: &dyn FileSystem, path: &Path) -> bool {
    file_system.is_folder(path) || !matches!(file_system.read_text(path), Ok(None))
}

/// Makes the files what they were. Answers those where that did not work.
fn put_all_back<'a>(
    file_system: &'a dyn FileSystem,
    files: &'a [PlannedFile],
) -> impl Iterator<Item = String> + 'a {
    files
        .iter()
        .filter(|file| !put_back(file_system, file))
        .map(|file| named(file.new_path.as_ref().unwrap_or(&file.path)))
}

/// Why one file was not written.
struct Failure {
    /// `None` if someone else wrote the file.
    error: Option<io::Error>,
    /// The file, if it could not be put back.
    left: Option<String>,
}

fn write(file_system: &dyn FileSystem, file: &PlannedFile) -> Result<(), Failure> {
    let failed = |error| Failure { error, left: None };
    match file_system.replace_text(&file.path, Some(&file.old), &file.new) {
        Ok(Replaced::Written) => {}
        Ok(Replaced::OtherText) => return Err(failed(None)),
        Err(error) => return Err(failed(Some(error))),
    }
    let Some(to) = &file.new_path else {
        return Ok(());
    };
    file_system.move_file(&file.path, to).map_err(|error| {
        let back = text_put_back(file_system, file);
        Failure {
            error: Some(error),
            left: (!back).then(|| named(&file.path)),
        }
    })
}

/// `false` if the file could not be made what it was.
fn put_back(file_system: &dyn FileSystem, file: &PlannedFile) -> bool {
    if let Some(path) = &file.new_path
        && file_system.move_file(path, &file.path).is_err()
    {
        return false;
    }
    text_put_back(file_system, file)
}

fn text_put_back(file_system: &dyn FileSystem, file: &PlannedFile) -> bool {
    matches!(
        file_system.replace_text(&file.path, Some(&file.new), &file.old),
        Ok(Replaced::Written)
    )
}

impl Plan {
    /// The plan that undoes this one.
    #[must_use]
    pub fn reversed(&self) -> Self {
        // The files lie where their folder went.
        let now = |path: &Path| {
            let moved = self
                .folders
                .iter()
                .find_map(|(from, to)| Some(to.join(path.strip_prefix(from).ok()?)));
            moved.unwrap_or_else(|| path.to_path_buf())
        };
        let files = self
            .files
            .iter()
            .map(|file| PlannedFile {
                path: now(file.new_path.as_ref().unwrap_or(&file.path)),
                new_path: file.new_path.as_ref().map(|_| now(&file.path)),
                old: file.new.clone(),
                new: file.old.clone(),
            })
            .collect();
        let folders = self.folders.iter().rev();
        let folders = folders
            .map(|(from, to)| (to.clone(), from.clone()))
            .collect();
        Self { files, folders }
    }

    /// Whether a file lies in a folder that gets another path.
    pub fn moves_folder_of(&self, path: &Path) -> bool {
        self.folders.iter().any(|(from, _)| path.starts_with(from))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;
    use crate::language_servers::editing::CodeRange;

    const ROOT: &str = "/work/shop";
    const FILE: &str = "/work/shop/src/Alt.php";
    const OTHER: &str = "/work/shop/src/Dienst.php";

    fn edit(line: u32, from: u32, to: u32, text: &str) -> CodeEdit {
        CodeEdit {
            range: CodeRange {
                from_line: line,
                from_column: from,
                to_line: line,
                to_column: to,
            },
            text: text.into(),
        }
    }

    /// `Alt` becomes `Neu`, in its own file, which is moved, and in one that uses it.
    fn renaming() -> (MemoryFileSystem, WorkspaceChange) {
        let files = MemoryFileSystem::new();
        files.add_file(FILE, "<?php\nclass Alt {}\n");
        files.add_file(OTHER, "<?php\nnew Alt(); new Alt();\n");
        let change = WorkspaceChange {
            edits: vec![
                (FILE.into(), vec![edit(1, 6, 9, "Neu")]),
                (
                    OTHER.into(),
                    vec![edit(1, 15, 18, "Neu"), edit(1, 4, 7, "Neu")],
                ),
            ],
            moves: vec![(FILE.into(), "/work/shop/src/Neu.php".into())],
        };
        (files, change)
    }

    #[test]
    fn counts_columns_like_the_protocol() {
        // The face takes two units, the umlaut one.
        assert_eq!(
            edited("ä😀 Alt", &[&edit(0, 4, 7, "Neu")]).unwrap(),
            "ä😀 Neu"
        );
        assert_eq!(edited("ab", &[&edit(0, 1, 9, "x")]), None);
    }

    #[test]
    fn renames_in_all_files_and_moves_the_one_of_the_class() {
        let (files, change) = renaming();

        let (plan, shown) = plan(&files, Path::new(ROOT), &change, "Alt").unwrap();
        carry_out(&files, &plan).unwrap();

        assert_eq!(shown[1].places.len(), 2);
        assert_eq!(shown[1].places[0].after, "(); new Alt();");
        let read = |path: &str| files.read_text(Path::new(path)).unwrap();
        assert_eq!(read(FILE), None);
        assert_eq!(
            read("/work/shop/src/Neu.php").unwrap(),
            "<?php\nclass Neu {}\n"
        );
        assert_eq!(read(OTHER).unwrap(), "<?php\nnew Neu(); new Neu();\n");
    }

    #[test]
    fn a_rename_can_be_undone() {
        let (files, change) = renaming();
        let (plan, _) = plan(&files, Path::new(ROOT), &change, "Alt").unwrap();
        carry_out(&files, &plan).unwrap();

        carry_out(&files, &plan.reversed()).unwrap();

        assert_eq!(
            files.read_text(Path::new(FILE)).unwrap().unwrap(),
            "<?php\nclass Alt {}\n"
        );
    }

    /// The module `shapes` of Rust becomes `forms`: its file, its folder, and who uses it.
    fn module() -> (MemoryFileSystem, WorkspaceChange) {
        let files = MemoryFileSystem::new();
        files.add_file("/work/shop/src/main.rs", "mod shapes;\n");
        files.add_file("/work/shop/src/shapes.rs", "pub mod round;\n");
        files.add_file("/work/shop/src/shapes/round.rs", "use crate::shapes;\n");
        files.add_file("/work/shop/src/shapes/flat.rs", "// flat\n");
        files.add_folder("/work/shop/src/shapes");
        let change = WorkspaceChange {
            edits: vec![
                (
                    "/work/shop/src/main.rs".into(),
                    vec![edit(0, 4, 10, "forms")],
                ),
                (
                    "/work/shop/src/shapes/round.rs".into(),
                    vec![edit(0, 11, 17, "forms")],
                ),
            ],
            moves: vec![
                (
                    "/work/shop/src/shapes.rs".into(),
                    "/work/shop/src/forms.rs".into(),
                ),
                (
                    "/work/shop/src/shapes".into(),
                    "/work/shop/src/forms".into(),
                ),
            ],
        };
        (files, change)
    }

    #[test]
    fn moves_the_folder_of_a_module_with_all_that_is_in_it_and_back() {
        let (files, change) = module();
        let read = |path: &str| {
            files
                .read_text(&Path::new("/work/shop/src").join(path))
                .unwrap()
        };

        let (plan, _) = plan(&files, Path::new(ROOT), &change, "shapes").unwrap();
        carry_out(&files, &plan).unwrap();

        assert_eq!(read("main.rs").unwrap(), "mod forms;\n");
        assert_eq!(read("forms.rs").unwrap(), "pub mod round;\n");
        assert_eq!(read("forms/round.rs").unwrap(), "use crate::forms;\n");
        assert_eq!(read("forms/flat.rs").unwrap(), "// flat\n");
        assert_eq!(read("shapes/round.rs"), None);

        carry_out(&files, &plan.reversed()).unwrap();

        assert_eq!(read("main.rs").unwrap(), "mod shapes;\n");
        assert_eq!(read("shapes.rs").unwrap(), "pub mod round;\n");
        assert_eq!(read("shapes/round.rs").unwrap(), "use crate::shapes;\n");
        assert_eq!(read("forms/flat.rs"), None);
    }

    #[test]
    fn writes_nothing_if_the_new_folder_is_there_already() {
        let (files, change) = module();
        let (plan, _) = plan(&files, Path::new(ROOT), &change, "shapes").unwrap();
        files.add_folder("/work/shop/src/forms");

        let result = carry_out(&files, &plan);

        assert!(matches!(result, Err(RenameError::Outdated { .. })));
        let main = files.read_text(Path::new("/work/shop/src/main.rs"));
        assert_eq!(main.unwrap().unwrap(), "mod shapes;\n");
    }

    #[test]
    fn writes_nothing_if_a_file_changed_since_the_preview() {
        let (files, change) = renaming();
        let (plan, _) = plan(&files, Path::new(ROOT), &change, "Alt").unwrap();
        files.add_file(OTHER, "<?php\n// claude was here\n");

        let result = carry_out(&files, &plan);

        assert_eq!(result, Err(RenameError::Outdated { path: OTHER.into() }));
        assert_eq!(
            files.read_text(Path::new(FILE)).unwrap().unwrap(),
            "<?php\nclass Alt {}\n"
        );
    }

    #[test]
    fn plans_nothing_where_another_text_stands_than_the_server_thinks() {
        let (files, change) = renaming();
        files.add_file(OTHER, "<?php\n// something else here\n");

        let result = plan(&files, Path::new(ROOT), &change, "Alt");

        assert_eq!(result, Err(RenameError::Outdated { path: OTHER.into() }));
    }

    #[test]
    fn leaves_foreign_packages_alone() {
        let (files, mut change) = renaming();
        let foreign = "/work/shop/vendor/x/A.php";
        files.add_file(foreign, "Alt");
        change
            .edits
            .push((foreign.into(), vec![edit(0, 0, 3, "Neu")]));

        let result = plan(&files, Path::new(ROOT), &change, "Alt");

        assert_eq!(
            result,
            Err(RenameError::Foreign {
                path: foreign.into()
            })
        );
    }

    #[test]
    fn puts_back_what_was_written_if_a_file_cannot_be() {
        let folder = std::env::temp_dir().join(format!("tower-rename-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let (first, second) = (folder.join("a.php"), folder.join("b.php"));
        std::fs::write(&first, "old").unwrap();
        std::fs::write(&second, "old").unwrap();
        let file = |path: &Path, new_path: Option<PathBuf>| PlannedFile {
            path: path.into(),
            new_path,
            old: "old".into(),
            new: "new".into(),
        };
        // There is no such folder to move the second one to.
        let plan = Plan {
            files: vec![
                file(&first, Some(folder.join("c.php"))),
                file(&second, Some(folder.join("nowhere/d.php"))),
            ],
            folders: Vec::new(),
        };

        let result = carry_out(&crate::file_system::LocalFileSystem, &plan);

        let left: Vec<_> = [&first, &second]
            .map(|path| std::fs::read_to_string(path).unwrap())
            .into();
        let count = std::fs::read_dir(&folder).unwrap().count();
        std::fs::remove_dir_all(&folder).unwrap();
        assert!(matches!(result, Err(RenameError::NotWritten { left, .. }) if left.is_empty()));
        assert_eq!(left, ["old", "old"]);
        assert_eq!(count, 2);
    }
}
