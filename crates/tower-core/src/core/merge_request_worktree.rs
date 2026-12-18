//! The worktree of a merge request (spec 0027, W1, W4, W5): its head in a worktree of Tower's
//! own, without a branch, the user's working copy untouched. Tower only touches worktrees
//! under its own folder (ADR 0021). Nothing in the review uses it yet: a later spec builds on
//! it, running the tests of a merge request was taken out again.

use std::path::{Path, PathBuf};

use super::Core;
use super::merge_request_comments::kept;
use crate::forge::ForgeError;
use crate::git_changes::run;

impl Core {
    /// Where the worktree of a merge request lies: `<projekt>-<nr>` in Tower's folder.
    fn review_worktree(&self, project: &Path, number: u32) -> PathBuf {
        let name = project.file_name().map_or_else(
            || "project".to_string(),
            |name| name.to_string_lossy().into_owned(),
        );
        self.review_worktrees.join(format!("{name}-{number}"))
    }

    fn has_worktree(&self, folder: &Path) -> bool {
        matches!(
            self.file_system.read_text(&folder.join(".git")),
            Ok(Some(_))
        )
    }

    /// The worktree of a merge request (W1), laid out at its head if there is none yet;
    /// `None` if git could not lay it out.
    ///
    /// # Errors
    ///
    /// Fails if the merge request is not known.
    pub fn merge_request_worktree(
        &self,
        project: &Path,
        number: u32,
    ) -> Result<Option<PathBuf>, ForgeError> {
        let folder = self.review_worktree(project, number);
        if self.has_worktree(&folder) {
            return Ok(Some(folder));
        }
        let (found, forges) = self.forge_of_project(project)?;
        let request = kept(forges, &found, project, number)?;
        let place = folder.display().to_string();
        let added = run(
            self.git.as_ref(),
            project,
            &["worktree", "add", "--detach", &place, &request.head],
        );
        Ok(added.map(|_| folder))
    }

    /// "Bring up to date" (W4): the worktree goes to the head the merge request has now.
    /// `false` if there is no worktree or git could not do it.
    ///
    /// # Errors
    ///
    /// Fails if the merge request is not known.
    pub fn update_merge_request_worktree(
        &self,
        project: &Path,
        number: u32,
    ) -> Result<bool, ForgeError> {
        let folder = self.review_worktree(project, number);
        if !self.has_worktree(&folder) {
            return Ok(false);
        }
        let (found, forges) = self.forge_of_project(project)?;
        let request = kept(forges, &found, project, number)?;
        let done = run(
            self.git.as_ref(),
            &folder,
            &["checkout", "--detach", &request.head],
        );
        Ok(done.is_some())
    }

    /// Removes the worktrees of merge requests that are no longer open (W5), except one a
    /// session works in. Only worktrees under Tower's own folder are touched.
    pub(super) fn remove_closed_worktrees(&self, project: &Path, open: &[u32]) {
        let Some(list) = run(
            self.git.as_ref(),
            project,
            &["worktree", "list", "--porcelain"],
        ) else {
            return;
        };
        let name = project
            .file_name()
            .map_or_default(|name| format!("{}-", name.to_string_lossy()));
        let sessions = self.sessions();
        let mut removed = false;
        for path in list
            .lines()
            .filter_map(|line| line.strip_prefix("worktree "))
        {
            let path = Path::new(path);
            if path.parent() != Some(self.review_worktrees.as_path()) {
                continue;
            }
            let number = path
                .file_name()
                .and_then(|file| file.to_str())
                .and_then(|file| file.strip_prefix(&name))
                .and_then(|number| number.parse::<u32>().ok());
            let Some(number) = number else { continue };
            let busy = sessions
                .iter()
                .any(|session| Path::new(&session.project_path).starts_with(path));
            if open.contains(&number) || busy {
                continue;
            }
            let place = path.display().to_string();
            run(
                self.git.as_ref(),
                project,
                &["worktree", "remove", "--force", &place],
            );
            removed = true;
        }
        if removed {
            run(self.git.as_ref(), project, &["worktree", "prune"]);
        }
    }
}
