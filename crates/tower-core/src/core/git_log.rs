//! What the core does for the Git log of a project (spec 0021). It only looks at Git.

use std::path::Path;

use super::Core;
use crate::file_view;
use crate::git_changes::FileDiff;
use crate::git_commit::{self, CommitDetail, CommitFile};
use crate::git_graph::Lane;
use crate::git_log::{self, GitAuthor, GitLogFilter, GitLogPage};
use crate::git_refs::{self, GitRefs};

impl Core {
    /// The branches and tags of a project. `None` if it is in no repository or Git is missing.
    pub fn git_refs(&self, project: &Path) -> Option<GitRefs> {
        git_refs::refs(self.git.as_ref(), project)
    }

    /// `count` commits of a project after the first `skip`, the newest first. `open` are the
    /// lanes of the graph the page before left.
    pub fn git_log_page(
        &self,
        project: &Path,
        filter: &GitLogFilter,
        skip: u32,
        count: u32,
        open: Vec<Option<Lane>>,
    ) -> Option<GitLogPage> {
        git_log::page(self.git.as_ref(), project, filter, skip, count, open)
    }

    /// Everyone who wrote commits in a project, led by the user.
    pub fn git_authors(&self, project: &Path) -> Vec<GitAuthor> {
        git_log::authors(self.git.as_ref(), project)
    }

    /// Files and folders of a project whose path holds the text.
    pub fn git_paths(&self, project: &Path, text: &str) -> Vec<String> {
        git_log::paths(self.git.as_ref(), project, text)
    }

    /// A commit with the files it changed.
    pub fn git_commit(&self, project: &Path, id: &str) -> Option<CommitDetail> {
        git_commit::detail(self.git.as_ref(), project, id)
    }

    /// The files that differ from before the oldest commit to the newest one.
    pub fn git_range(&self, project: &Path, oldest: &str, newest: &str) -> Option<Vec<CommitFile>> {
        git_commit::files(self.git.as_ref(), project, oldest, newest)
    }

    /// How one of these files differs, and whether it is still there today. `root` is the
    /// folder the repository starts at.
    pub fn git_commit_diff(
        &self,
        project: &Path,
        root: &Path,
        commits: (&str, &str),
        file: (&str, Option<&str>),
    ) -> Option<FileDiff> {
        let (oldest, newest) = commits;
        let (path, before) = file;
        let mut diff = git_commit::diff(self.git.as_ref(), project, oldest, newest, path, before)?;

        let today = root.join(path);
        diff.missing = file_view::is_missing(self.file_system.as_ref(), &today.to_string_lossy());
        Some(diff)
    }
}

#[cfg(test)]
mod tests {
    //! Against a real `git`: whether it understands what Tower asks and Tower its answers.

    use std::path::PathBuf;
    use std::process::Command;

    use super::*;
    use crate::git_changes::GitState;
    use crate::git_refs::GitRefKind;
    use crate::git_stash::LocalGit;

    struct Repository(PathBuf);

    impl Drop for Repository {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    impl Repository {
        fn new(name: &str) -> Self {
            let folder = std::env::temp_dir().join(format!("tower-{name}-{}", std::process::id()));
            std::fs::create_dir_all(&folder).unwrap();
            let repository = Self(folder);
            repository.git(&["init", "-q", "-b", "main"]);
            repository
        }

        fn git(&self, arguments: &[&str]) {
            let done = Command::new("git")
                .current_dir(&self.0)
                .args(["-c", "user.name=Ada", "-c", "user.email=ada@x.org"])
                .args(arguments)
                .env("GIT_CONFIG_GLOBAL", "/dev/null")
                .output()
                .unwrap();
            assert!(done.status.success(), "{arguments:?}: {done:?}");
        }

        fn commit(&self, file: &str, text: &str, message: &str) {
            std::fs::write(self.0.join(file), text).unwrap();
            self.git(&["add", "-A"]);
            self.git(&["commit", "-q", "-m", message]);
        }
    }

    /// `main` with a merged branch, and a tag on the first commit.
    fn merged(name: &str) -> Repository {
        let repository = Repository::new(name);
        repository.commit("a.txt", "eins\n", "Anfang");
        repository.git(&["tag", "-a", "v1", "-m", "Version 1"]);
        repository.git(&["checkout", "-q", "-b", "feature/b"]);
        repository.commit("[b].txt", "b\n", "B dazu");
        repository.git(&["checkout", "-q", "main"]);
        repository.commit("a.txt", "eins\nzwei\n", "A geändert");
        repository.git(&["merge", "-q", "--no-ff", "-m", "Merge", "feature/b"]);
        repository
    }

    fn subjects(repository: &Repository, filter: &GitLogFilter) -> Vec<String> {
        git_log::page(&LocalGit, &repository.0, filter, 0, 500, Vec::new())
            .unwrap()
            .commits
            .into_iter()
            .map(|commit| commit.subject)
            .collect()
    }

    #[test]
    fn a_real_git_gives_refs_history_and_files() {
        let repository = merged("log");

        let refs = git_refs::refs(&LocalGit, &repository.0).unwrap();
        let page = git_log::page(
            &LocalGit,
            &repository.0,
            &GitLogFilter::default(),
            0,
            500,
            Vec::new(),
        )
        .unwrap();

        let names: Vec<(GitRefKind, &str)> = refs
            .refs
            .iter()
            .map(|found| (found.kind, found.name.as_str()))
            .collect();
        assert_eq!(
            names,
            [
                (GitRefKind::Local, "feature/b"),
                (GitRefKind::Local, "main"),
                (GitRefKind::Tag, "v1"),
            ]
        );
        assert_eq!(page.commits.len(), 4);
        assert_eq!(refs.head.as_ref(), Some(&page.commits[0].id));
        assert_eq!(refs.refs[2].commit, page.commits[3].id);
        assert_eq!(page.commits[0].parents.len(), 2);
        assert_eq!(page.open, []);

        // A merge shows what it brought to the branch it went into.
        let merge = git_commit::detail(&LocalGit, &repository.0, &page.commits[0].id).unwrap();
        assert_eq!(merge.files.len(), 1);
        assert_eq!(merge.files[0].path, "[b].txt");
        assert_eq!(merge.files[0].state, GitState::Added);
        assert_eq!(merge.files[0].added, Some(1));
        assert_eq!(merge.branches, ["main"]);

        let (first, last) = (&page.commits[3].id, &page.commits[0].id);
        let all = git_commit::files(&LocalGit, &repository.0, first, last).unwrap();
        assert_eq!(all.len(), 2);
        let diff = git_commit::diff(&LocalGit, &repository.0, first, first, "a.txt", None).unwrap();
        assert!(diff.diff.ends_with("+eins\n"), "{}", diff.diff);
    }

    #[test]
    fn a_real_git_understands_the_filters() {
        let repository = merged("filter");
        let filter = |change: fn(&mut GitLogFilter)| {
            let mut filter = GitLogFilter::default();
            change(&mut filter);
            subjects(&repository, &filter)
        };

        assert_eq!(filter(|filter| filter.text = "GEÄNDERT".into()).len(), 1);
        assert_eq!(
            filter(|filter| filter.refs = vec!["refs/heads/feature/b".into()]),
            ["B dazu", "Anfang"]
        );
        assert_eq!(
            filter(|filter| filter.paths = vec!["[b].txt".into()]),
            ["B dazu"]
        );
        assert_eq!(
            filter(|filter| filter.authors = vec!["ada@x.org".into()]).len(),
            4
        );
        assert_eq!(
            filter(|filter| filter.authors = vec!["da@x.org".into()]).len(),
            0
        );
        assert_eq!(filter(|filter| filter.until = Some(1_000_000_000)).len(), 0);
        assert_eq!(filter(|filter| filter.since = Some(1_000_000_000)).len(), 4);

        let authors = git_log::authors(&LocalGit, &repository.0);
        assert_eq!(authors.len(), 1);
        assert_eq!(git_log::paths(&LocalGit, &repository.0, "B]"), ["[b].txt"]);
    }

    #[test]
    fn a_real_git_before_the_first_commit_has_an_empty_history() {
        let repository = Repository::new("empty");

        assert_eq!(
            subjects(&repository, &GitLogFilter::default()),
            [] as [&str; 0]
        );
        assert_eq!(git_refs::refs(&LocalGit, &repository.0).unwrap().head, None);
    }
}
