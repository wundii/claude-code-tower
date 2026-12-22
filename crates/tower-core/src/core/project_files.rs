//! What the core does with all files of a session's project (spec 0028): the folders of its
//! tree, and the search for files and for text in them. Only what lies in the folder of the
//! session is read.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use super::Core;
use super::files::touches_of;
use crate::file_view;
use crate::folder_watch::{self, FolderWatch};
use crate::git_changes::{self, GitState, GitStatus};
use crate::project_files::{
    self, FoundFile, FoundFiles, FoundLines, MOST_FILES, Project, ProjectTree, Words,
};
use crate::session::SessionPlace;
use crate::session_files;

/// How long a search takes what Git said for the one before.
const STATUS_KEPT_SECONDS: u32 = 10;

/// What Git said about a folder, and when, in seconds since 1970.
#[derive(Debug, Default)]
pub(super) struct SearchedStatus(Mutex<Option<(PathBuf, u32, Arc<GitStatus>)>>);

impl Core {
    /// What lies in some folders of the session's project, each named from its folder on.
    /// `None` if Tower has no such session.
    pub fn project_tree(
        &self,
        session_id: &str,
        paths: &[String],
        with_ignored: bool,
    ) -> Option<ProjectTree> {
        let folder = self.place_of(session_id)?.folder;
        let status = git_changes::status(self.git.as_ref(), &folder);

        Some(project_files::tree(
            &self.project(&folder, &status, with_ignored),
            paths,
        ))
    }

    /// Gives the core what watches the folders of the tree that is shown (spec 0043).
    #[must_use]
    pub fn with_folder_watch(mut self, watch: Arc<dyn FolderWatch>) -> Self {
        self.folder_watch = watch;
        self
    }

    /// Watches the project folder of the session and these folders of its tree (each named
    /// from the project folder on), and nothing else (spec 0043, BA3 and BA6). Without a
    /// session, or with one Tower does not have, nothing is watched any more.
    pub fn watch_project_folders(&self, session_id: Option<&str>, paths: &[String]) {
        let folder = session_id
            .and_then(|session_id| self.place_of(session_id))
            .map(|place| place.folder);

        self.folder_watch
            .watch(&folder_watch::folders_of_tree(folder.as_deref(), paths));
    }

    /// Looks for files by name. Without a text it gives those the session touched, the one
    /// touched last first. `None` if Tower has no such session or another search was started
    /// in the meantime.
    pub fn find_project_files(
        &self,
        session_id: &str,
        text: &str,
        with_ignored: bool,
    ) -> Option<FoundFiles> {
        let turn = self.project_search.start();
        let place = self.place_of(session_id)?;
        let status = self.status_for_search(&place.folder);
        if text.trim().is_empty() {
            return Some(self.touched_files(&place, &status, with_ignored));
        }

        project_files::find_files(
            &self.project(&place.folder, &status, with_ignored),
            text,
            &turn,
        )
    }

    /// Looks for a text in the files. `None` if Tower has no such session or another search
    /// was started in the meantime.
    pub fn find_project_text(
        &self,
        session_id: &str,
        text: &str,
        with_ignored: bool,
    ) -> Option<FoundLines> {
        let turn = self.project_search.start();
        let folder = self.place_of(session_id)?.folder;
        let status = self.status_for_search(&folder);

        project_files::find_text(&self.project(&folder, &status, with_ignored), text, &turn)
    }

    /// Ends the search that runs.
    pub fn cancel_project_search(&self) {
        self.project_search.cancel();
    }

    fn project<'a>(
        &'a self,
        folder: &'a Path,
        status: &'a GitStatus,
        with_ignored: bool,
    ) -> Project<'a> {
        Project {
            file_system: self.file_system.as_ref(),
            status,
            folder,
            with_ignored,
        }
    }

    fn touched_files(
        &self,
        place: &SessionPlace,
        status: &GitStatus,
        with_ignored: bool,
    ) -> FoundFiles {
        let mut files: Vec<FoundFile> = session_files::files(&touches_of(place), status, &[])
            .into_iter()
            .filter(|file| with_ignored || file.git != Some(GitState::Ignored))
            .filter(|file| !file_view::is_missing(self.file_system.as_ref(), &file.path))
            // Only a file in the folder has a state.
            .filter_map(|file| {
                let git = file.git?;
                Some(FoundFile::of(file.shown_path, git, &Words::of("")))
            })
            .take(MOST_FILES + 1)
            .collect();
        let more = files.len() > MOST_FILES;
        files.truncate(MOST_FILES);

        FoundFiles { files, more }
    }

    /// What Git says about the folder, or said a moment ago: asking takes longer than finding
    /// a file, and while the user types every letter is a search.
    fn status_for_search(&self, folder: &Path) -> Arc<GitStatus> {
        let now = (self.now)();
        let mut kept = self
            .searched_status
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if let Some((of, at, status)) = kept.as_ref()
            && of == folder
            && now.abs_diff(*at) < STATUS_KEPT_SECONDS
        {
            return status.clone();
        }

        let status = Arc::new(git_changes::status(self.git.as_ref(), folder));
        *kept = Some((folder.to_path_buf(), now, status.clone()));

        status
    }
}
