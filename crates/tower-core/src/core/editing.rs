//! The editor (spec 0044): only files of a project are opened for writing, never through a
//! link that leads out of it and never in Git's own folder.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use super::Core;
use crate::dictation::Timer;
use crate::editing::{
    EditDecision, EditDecisionError, Editing, EditingEvents, Locked, MergePart, OpenedFile,
};
use crate::folder_watch::FolderWatch;

impl Core {
    /// Lets files be edited. `watch` watches their folders; who makes it calls
    /// [`Core::refresh_edited_files`] when something changed there.
    #[must_use]
    pub fn with_editing(
        mut self,
        events: Arc<dyn EditingEvents>,
        timer: Arc<dyn Timer>,
        watch: Arc<dyn FolderWatch>,
    ) -> Self {
        let editing = Editing::new(
            self.file_system.clone(),
            events,
            timer,
            self.data_folder.join(DRAFTS_FOLDER),
        );
        self.sessions
            .tell_when_claude_writes(Arc::new(editing.clone()));
        self.editing = Some(editing);
        self.edit_watch = watch;
        self
    }

    /// The file without links in its path, if the editor may write it.
    pub(super) fn editable(&self, path: &Path) -> Option<PathBuf> {
        let path = self.file_system.resolve(path).ok()?;
        let in_a_project = self
            .projects()
            .iter()
            .filter_map(|project| self.file_system.resolve(Path::new(&project.path)).ok())
            .any(|root| path.starts_with(root));
        let of_git = path.components().any(|part| part.as_os_str() == ".git");

        (in_a_project && !of_git).then_some(path)
    }

    /// Opens a file in the editor. A relative path is taken from `base`.
    pub fn open_for_editing(&self, base: Option<&Path>, path: &str) -> OpenedFile {
        let path = base.map_or_else(|| PathBuf::from(path), |base| base.join(path));
        let Some(editing) = &self.editing else {
            return OpenedFile::Locked {
                reason: Locked::Outside,
            };
        };

        // The copy of a file that was deleted since a crash stays unused: spec 0044, "Offen".
        let opened = match self.editable(&path) {
            Some(path) => editing.open(&path),
            None if self.file_system.resolve(&path).is_err() => OpenedFile::Missing,
            None => OpenedFile::Locked {
                reason: Locked::Outside,
            },
        };
        self.edit_watch.watch(&editing.folders());
        opened
    }

    /// The user typed into a file of the editor. `text` is all of it now, typed on the text
    /// with this `generation`; `revision` counts on with each change.
    pub fn edit_file(&self, path: &Path, generation: u32, revision: u32, text: String) {
        if let Some(editing) = &self.editing {
            editing.edit(path, generation, revision, text);
        }
    }

    /// Saves a file of the editor now, if Claude does not write it and no conflict is open.
    pub fn save_edited_file(&self, path: &Path) {
        if let Some(editing) = &self.editing {
            editing.save_now(path);
        }
    }

    /// The editor of the file is closed; it is saved before.
    pub fn close_edited_file(&self, path: &Path) {
        if let Some(editing) = &self.editing {
            editing.close(path);
            self.edit_watch.watch(&editing.folders());
        }
    }

    /// Something changed in a folder of a file in the editor.
    pub fn refresh_edited_files(&self) {
        if let Some(editing) = &self.editing {
            editing.refresh();
        }
    }

    /// Both texts of a conflict brought together, with the places that need a choice.
    pub fn edit_conflict(&self, path: &Path, number: u32) -> Option<Vec<MergePart>> {
        self.editing.as_ref()?.conflict(path, number)
    }

    /// The user decided a conflict.
    ///
    /// # Errors
    ///
    /// Fails if the conflict is not the present one or a choice is missing.
    pub fn decide_edit_conflict(
        &self,
        path: &Path,
        number: u32,
        decision: &EditDecision,
    ) -> Result<(), EditDecisionError> {
        self.editing
            .as_ref()
            .ok_or(EditDecisionError::NotOpen)?
            .decide(path, number, decision)
    }

    /// Takes the last decision in a conflict back.
    ///
    /// # Errors
    ///
    /// Fails if the text or the file changed since.
    pub fn take_back_edit_decision(&self, path: &Path) -> Result<(), EditDecisionError> {
        self.editing
            .as_ref()
            .ok_or(EditDecisionError::NotOpen)?
            .take_back_decision(path)
    }
}

/// Where the copies of unsaved texts lie, in Tower's own folder.
const DRAFTS_FOLDER: &str = "drafts";

#[cfg(test)]
mod tests {
    use super::super::tests::outside;
    use super::*;
    use crate::dictation::ThreadTimer;
    use crate::editing::NoEditingEvents;
    use crate::environment::Environment;
    use crate::file_system::MemoryFileSystem;
    use crate::folder_watch::RecordingFolderWatch;

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    fn core() -> (Core, Arc<RecordingFolderWatch>) {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder("/work/shop");
        files.add_file("/work/shop/src/a.php", "a\n");
        files.add_file("/work/shop/.git/config", "a\n");
        files.add_file("/etc/passwd", "a\n");
        let watch = Arc::new(RecordingFolderWatch::default());
        let core = Core::start(&Home, outside(&files), "1.2.3")
            .unwrap()
            .with_editing(
                Arc::new(NoEditingEvents),
                Arc::new(ThreadTimer),
                watch.clone(),
            );
        core.add_project(Path::new("/work/shop")).unwrap();
        (core, watch)
    }

    #[test]
    fn a_file_of_a_project_is_opened_and_its_folder_watched_until_it_is_closed() {
        let (core, watch) = core();

        let opened = core.open_for_editing(Some(Path::new("/work/shop")), "src/a.php");

        assert!(matches!(opened, OpenedFile::Text { .. }));
        assert_eq!(watch.watched(), [PathBuf::from("/work/shop/src")]);
        core.close_edited_file(Path::new("/work/shop/src/a.php"));
        assert_eq!(watch.watched(), Vec::<PathBuf>::new());
    }

    #[test]
    fn nothing_outside_of_projects_or_of_git_is_opened_for_writing() {
        let (core, _) = core();

        for path in ["/etc/passwd", "/work/shop/.git/config"] {
            assert_eq!(
                core.open_for_editing(None, path),
                OpenedFile::Locked {
                    reason: Locked::Outside
                }
            );
        }
    }
}
