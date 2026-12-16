//! What Git says about the files of a folder against the last commit: which ones differ, how
//! one of them differs, and putting one back to the state of the last commit.
//!
//! All of it runs `git` in the folder, behind the [`GitRunner`] trait. Paths are always given
//! from that folder on and taken by their letters (`--literal-pathspecs`), so a file named
//! `*.rs` never stands for every Rust file.

use std::collections::HashMap;
use std::fmt;
use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::file_system::FileSystem;
use crate::git_stash::{self, GitRunner};
use crate::timeline::FileEdit;

/// How a file differs from the last commit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum GitState {
    /// As in the last commit.
    Unchanged,
    Modified,
    /// New and already added to the index.
    Added,
    /// New and not known to Git.
    Untracked,
    Deleted,
    /// Not known to Git and named in a `.gitignore` or in `.git/info/exclude`: built or fetched, not written.
    Ignored,
    /// The folder is in no repository, or `git` cannot be run.
    NoRepository,
}

impl GitState {
    /// The last commit has another content of the file, which can be brought back.
    pub fn can_be_discarded(self) -> bool {
        matches!(self, GitState::Modified | GitState::Deleted)
    }
}

/// How a file differs from the last commit, as a unified diff.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    /// Empty if the file does not differ.
    pub diff: String,
    /// The language of the file, in the names code blocks use, so its lines can be coloured.
    /// Empty if it is not known.
    pub language: String,
    /// The file is a picture Git cannot show a diff of (not one written as text, like SVG):
    /// the picture as it is now, as a `data:` URL the UI can draw. `None` for any other file
    /// and for a picture that is gone.
    pub image: Option<String>,
    /// There is no such file (any more) where it was written.
    pub missing: bool,
    /// The diff was longer than Tower shows; its end is missing.
    pub shortened: bool,
    /// Git could compare the file with the last commit. It cannot for a file outside the
    /// folder or its repository, one that is gone again, and one that is no text.
    pub compared: bool,
    /// What the session itself wrote to the file, oldest first. Only given when there is no
    /// diff: the session's work is committed already or undone again, or Git cannot compare.
    pub edits: Vec<FileEdit>,
}

/// Why a file could not be put back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum DiscardError {
    /// Tower has no session with this id.
    UnknownSession,
    /// Claude is working in the session and may be writing the file right now.
    AtWork,
    /// The session did not touch this file.
    NotOfSession,
    /// The file does not differ from the last commit, or Git does not know it.
    NothingToDiscard,
    /// Git did not put the file back.
    GitFailed,
}

impl fmt::Display for DiscardError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let reason = match self {
            DiscardError::UnknownSession => "there is no such session",
            DiscardError::AtWork => "the session is at work",
            DiscardError::NotOfSession => "the session did not touch the file",
            DiscardError::NothingToDiscard => "the file has no change Git can take back",
            DiscardError::GitFailed => "git did not restore the file",
        };

        write!(formatter, "the change was not discarded: {reason}")
    }
}

impl std::error::Error for DiscardError {}

/// The files of a folder that differ from the last commit.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GitStatus {
    /// The changed and ignored paths from the folder on that was asked about. Git names a
    /// folder it does not know instead of every file in it; that one ends in `/`. `None` if
    /// the folder is in no repository.
    changed: Option<HashMap<String, GitState>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ChangedPath {
    /// From the folder that was asked about on. An untracked folder ends in `/`.
    path: String,
    state: GitState,
}

impl GitStatus {
    /// The state of a file, its path given from the folder on that was asked about.
    pub fn state_of(&self, path: &str) -> GitState {
        let Some(changed) = &self.changed else {
            return GitState::NoRepository;
        };

        let folders = path.match_indices('/').map(|(at, _)| &path[..=at]);
        std::iter::once(path)
            .chain(folders)
            .find_map(|known| changed.get(known))
            .copied()
            .unwrap_or(GitState::Unchanged)
    }

    /// The folder that was asked about is in a repository.
    pub fn in_repository(&self) -> bool {
        self.changed.is_some()
    }
}

/// Takes paths by their letters instead of as patterns.
const LITERAL: &str = "--literal-pathspecs";
/// Where the folder lies in its repository: empty at the top, otherwise like `ui/src/`.
const PREFIX: [&str; 2] = ["rev-parse", "--show-prefix"];
/// One entry per changed or ignored file, ended by a NUL, paths unquoted and from the top of the
/// repository on.
const STATUS: [&str; 4] = ["status", "--porcelain=v1", "-z", "--ignored"];

/// Like `STATUS`, but every file of an untracked folder by itself and nothing ignored.
const CHANGED_FILES: [&str; 4] = ["status", "--porcelain=v1", "-z", "--untracked-files=all"];

/// Every file of the folder that differs from the last commit, with its path from the
/// folder on, in the order Git names them. Empty if the folder is in no repository.
pub fn changed_files(git: &dyn GitRunner, folder: &Path) -> Vec<(String, GitState)> {
    let Some(prefix) = run(git, folder, &PREFIX) else {
        return Vec::new();
    };
    let Some(entries) = run(git, folder, &CHANGED_FILES) else {
        return Vec::new();
    };

    parse_status(&entries, prefix.trim_end_matches('\n'))
        .into_iter()
        .filter(|entry| !entry.path.ends_with('/'))
        .map(|entry| (entry.path, entry.state))
        .collect()
}

/// Every file of the folder that differs from an earlier commit, whether the change is
/// committed or not, with its path from the folder on. Files Git does not know are new.
pub fn files_since(git: &dyn GitRunner, folder: &Path, commit: &str) -> Vec<(String, GitState)> {
    let Some(prefix) = run(git, folder, &PREFIX) else {
        return Vec::new();
    };
    // A state and a path in turn, each ended by a NUL, paths from the top of the repository.
    let arguments = ["diff", "--name-status", "--no-renames", "-z", commit];
    let Some(entries) = run(git, folder, &arguments) else {
        return Vec::new();
    };

    let mut fields = entries.split('\0');
    let mut files = Vec::new();
    while let (Some(letter), Some(path)) = (fields.next(), fields.next()) {
        if let Some(path) = path.strip_prefix(prefix.trim_end_matches('\n')) {
            let state = match letter {
                "A" => GitState::Added,
                "D" => GitState::Deleted,
                _ => GitState::Modified,
            };
            files.push((path.to_string(), state));
        }
    }
    files.extend(
        changed_files(git, folder)
            .into_iter()
            .filter(|(_, state)| *state == GitState::Untracked),
    );

    files
}

/// Asks Git which files of the folder differ from the last commit.
pub fn status(git: &dyn GitRunner, folder: &Path) -> GitStatus {
    let changed = run(git, folder, &PREFIX).and_then(|prefix| {
        let entries = run(git, folder, &STATUS)?;

        let mut changed = HashMap::new();
        for entry in parse_status(&entries, prefix.trim_end_matches('\n')) {
            // A file that was taken out of the index has a second entry: the first counts.
            changed.entry(entry.path).or_insert(entry.state);
        }

        Some(changed)
    });

    GitStatus { changed }
}

/// How the file differs from a commit, e.g. `HEAD`. `path` is given from the folder on. `None` if
/// Git cannot say, for instance because the folder is in no repository or the file is no
/// text.
pub fn diff(
    git: &dyn GitRunner,
    file_system: &dyn FileSystem,
    folder: &Path,
    path: &str,
    commit: &str,
) -> Option<FileDiff> {
    let state = status(git, folder).state_of(path);
    let diff = if matches!(state, GitState::Untracked | GitState::Ignored) {
        // Git has nothing to compare a file with that it does not know: all of it is new.
        let text = file_system.read_text(&folder.join(path)).ok().flatten()?;
        all_added(path, &text)
    } else {
        let arguments = [
            LITERAL,
            "diff",
            "--no-color",
            "--no-ext-diff",
            commit,
            "--",
            path,
        ];
        run(git, folder, &arguments)?
    };
    let shown = git_stash::shorten(diff);

    Some(FileDiff {
        diff: shown.diff,
        language: String::new(),
        image: None,
        missing: false,
        shortened: shown.shortened,
        compared: true,
        edits: Vec::new(),
    })
}

/// Puts the file back to the state of the last commit, in the index and in the folder. What
/// was in the file is lost. `path` is given from the folder on.
///
/// # Errors
///
/// Fails if Git does not know the file as changed or deleted, or does not restore it.
pub fn discard(git: &dyn GitRunner, folder: &Path, path: &str) -> Result<(), DiscardError> {
    if !status(git, folder).state_of(path).can_be_discarded() {
        return Err(DiscardError::NothingToDiscard);
    }

    // `git restore` would say the same, but only a Git from 2.23 on knows it.
    let arguments = [LITERAL, "checkout", "HEAD", "--", path];
    match run(git, folder, &arguments) {
        Some(_) => Ok(()),
        None => Err(DiscardError::GitFailed),
    }
}

/// What git printed, or `None` if it failed or could not be started.
pub(crate) fn run(git: &dyn GitRunner, folder: &Path, arguments: &[&str]) -> Option<String> {
    let output = git.run(folder, arguments).ok()?;

    output.succeeded.then_some(output.stdout)
}

/// Reads the entries of `git status --porcelain=v1 -z`: two letters, a space, the path, a
/// NUL. Only paths below `prefix` are kept, without it.
fn parse_status(entries: &str, prefix: &str) -> Vec<ChangedPath> {
    let mut changed = Vec::new();
    let mut entries = entries.split('\0');

    while let Some(entry) = entries.next() {
        let (Some(letters), Some(path)) = (entry.get(..2), entry.get(3..)) else {
            continue;
        };
        let (in_index, in_folder) = letters.split_at(1);

        let mut keep = |path: &str, state: GitState| {
            if let Some(path) = path.strip_prefix(prefix) {
                changed.push(ChangedPath {
                    path: path.to_string(),
                    state,
                });
            }
        };

        // A renamed or copied file has a second entry: the path it had before.
        if matches!(in_index, "R" | "C") {
            let before = entries.next();
            if let (Some(before), "R") = (before, in_index) {
                keep(before, GitState::Deleted);
            }
            keep(path, GitState::Added);
            continue;
        }

        keep(path, state(in_index, in_folder));
    }

    changed
}

/// What the two letters of an entry mean against the last commit.
fn state(in_index: &str, in_folder: &str) -> GitState {
    match (in_index, in_folder) {
        ("?", _) => GitState::Untracked,
        ("!", _) => GitState::Ignored,
        // Not in the last commit, whatever happened to it since.
        ("A", _) => GitState::Added,
        ("D", _) | (_, "D") => GitState::Deleted,
        _ => GitState::Modified,
    }
}

/// A diff that adds every line of the text, as Git writes it for a new file.
pub(crate) fn all_added(path: &str, text: &str) -> String {
    let lines: Vec<&str> = text.lines().collect();
    let mut diff = format!(
        "diff --git a/{path} b/{path}\nnew file\n--- /dev/null\n+++ b/{path}\n@@ -0,0 +1,{} @@\n",
        lines.len()
    );
    for line in lines {
        diff.push('+');
        diff.push_str(line);
        diff.push('\n');
    }

    diff
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;
    use crate::git_stash::FakeGit;

    const DIFF_OF_MAIN: [&str; 7] = [
        LITERAL,
        "diff",
        "--no-color",
        "--no-ext-diff",
        "HEAD",
        "--",
        "src/main.rs",
    ];
    const RESTORE_MAIN: [&str; 5] = [LITERAL, "checkout", "HEAD", "--", "src/main.rs"];

    fn folder() -> &'static Path {
        Path::new("/work/tower")
    }

    /// A git whose repository has these entries in its status, seen from a folder with this
    /// prefix.
    fn git_with_status(prefix: &str, entries: &[&str]) -> FakeGit {
        let mut git = FakeGit::new();
        git.answer(&PREFIX, &format!("{prefix}\n"));
        let mut status = entries.join("\0");
        if !entries.is_empty() {
            status.push('\0');
        }
        git.answer(&STATUS, &status);
        git
    }

    #[test]
    fn a_file_git_does_not_name_is_unchanged() {
        let git = git_with_status("", &[" M src/main.rs"]);

        let status = status(&git, folder());

        assert_eq!(status.state_of("src/lib.rs"), GitState::Unchanged);
    }

    #[test]
    fn reads_the_state_of_each_file_from_the_two_letters() {
        let git = git_with_status(
            "",
            &[
                " M changed.rs",
                "M  staged.rs",
                "MM both.rs",
                "A  added.rs",
                "AD added-and-gone.rs",
                " D deleted.rs",
                "D  removed.rs",
                "UU conflict.rs",
                "?? new.rs",
            ],
        );

        let status = status(&git, folder());

        assert_eq!(status.state_of("changed.rs"), GitState::Modified);
        assert_eq!(status.state_of("staged.rs"), GitState::Modified);
        assert_eq!(status.state_of("both.rs"), GitState::Modified);
        assert_eq!(status.state_of("added.rs"), GitState::Added);
        assert_eq!(status.state_of("added-and-gone.rs"), GitState::Added);
        assert_eq!(status.state_of("deleted.rs"), GitState::Deleted);
        assert_eq!(status.state_of("removed.rs"), GitState::Deleted);
        assert_eq!(status.state_of("conflict.rs"), GitState::Modified);
        assert_eq!(status.state_of("new.rs"), GitState::Untracked);
    }

    #[test]
    fn a_file_in_an_untracked_folder_is_untracked() {
        let git = git_with_status("", &["?? drafts/"]);

        let status = status(&git, folder());

        assert_eq!(status.state_of("drafts/deep/a.md"), GitState::Untracked);
        assert_eq!(status.state_of("drafts.md"), GitState::Unchanged);
    }

    #[test]
    fn lists_every_changed_file_of_the_folder() {
        let mut git = FakeGit::new();
        git.answer(&PREFIX, "ui/\n");
        git.answer(
            &CHANGED_FILES,
            " M ui/src/main.ts\0?? ui/drafts/a.md\0 M README.md\0",
        );

        let changed = changed_files(&git, folder());

        assert_eq!(
            changed,
            [
                ("src/main.ts".to_string(), GitState::Modified),
                ("drafts/a.md".to_string(), GitState::Untracked),
            ]
        );
    }

    #[test]
    fn no_repository_has_no_changed_files() {
        assert_eq!(changed_files(&FakeGit::new(), folder()), Vec::new());
    }

    #[test]
    fn a_file_in_an_ignored_folder_is_ignored() {
        let git = git_with_status("", &["!! target/", "!! .env"]);

        let status = status(&git, folder());

        assert_eq!(status.state_of("target/debug/tower"), GitState::Ignored);
        assert_eq!(status.state_of(".env"), GitState::Ignored);
        assert_eq!(status.state_of("src/main.rs"), GitState::Unchanged);
    }

    #[test]
    fn a_renamed_file_is_deleted_under_its_old_name_and_added_under_its_new_one() {
        let git = git_with_status("", &["R  new.rs", "old.rs", " M other.rs"]);

        let status = status(&git, folder());

        assert_eq!(status.state_of("old.rs"), GitState::Deleted);
        assert_eq!(status.state_of("new.rs"), GitState::Added);
        assert_eq!(status.state_of("other.rs"), GitState::Modified);
    }

    #[test]
    fn a_path_with_spaces_is_read_whole() {
        let git = git_with_status("", &[" M my notes.txt"]);

        let status = status(&git, folder());

        assert_eq!(status.state_of("my notes.txt"), GitState::Modified);
    }

    #[test]
    fn paths_are_seen_from_the_folder_when_it_lies_below_the_top_of_the_repository() {
        let git = git_with_status("ui/", &[" M ui/src/app.ts", " M core/lib.rs"]);

        let status = status(&git, folder());

        assert_eq!(status.state_of("src/app.ts"), GitState::Modified);
        assert_eq!(status.state_of("core/lib.rs"), GitState::Unchanged);
        assert_eq!(status.state_of("lib.rs"), GitState::Unchanged);
    }

    #[test]
    fn a_folder_outside_a_repository_has_no_repository() {
        let status = status(&FakeGit::new(), folder());

        assert_eq!(status.state_of("src/main.rs"), GitState::NoRepository);
    }

    #[test]
    fn a_machine_without_git_has_no_repository() {
        let status = status(&FakeGit::not_installed(), folder());

        assert_eq!(status.state_of("src/main.rs"), GitState::NoRepository);
    }

    #[test]
    fn only_changed_and_deleted_files_can_be_discarded() {
        assert!(GitState::Modified.can_be_discarded());
        assert!(GitState::Deleted.can_be_discarded());
        assert!(!GitState::Unchanged.can_be_discarded());
        assert!(!GitState::Added.can_be_discarded());
        assert!(!GitState::Untracked.can_be_discarded());
        assert!(!GitState::NoRepository.can_be_discarded());
    }

    #[test]
    fn the_diff_of_a_changed_file_is_the_one_git_gives_against_the_last_commit() {
        let mut git = git_with_status("", &[" M src/main.rs"]);
        git.answer(&DIFF_OF_MAIN, "-old\n+new\n");

        let diff = diff(
            &git,
            &MemoryFileSystem::new(),
            folder(),
            "src/main.rs",
            "HEAD",
        );

        assert_eq!(
            diff,
            Some(FileDiff {
                diff: "-old\n+new\n".to_string(),
                language: String::new(),
                image: None,
                missing: false,
                shortened: false,
                compared: true,
                edits: Vec::new(),
            })
        );
    }

    #[test]
    fn the_diff_of_an_untracked_file_adds_all_of_its_lines() {
        let git = git_with_status("", &["?? notes.md"]);
        let files = MemoryFileSystem::new();
        files.add_file("/work/tower/notes.md", "# Notes\n\nfirst\n");

        let diff = diff(&git, &files, folder(), "notes.md", "HEAD").unwrap();

        assert_eq!(
            diff.diff,
            "diff --git a/notes.md b/notes.md\nnew file\n--- /dev/null\n+++ b/notes.md\n\
             @@ -0,0 +1,3 @@\n+# Notes\n+\n+first\n"
        );
    }

    #[test]
    fn an_untracked_file_that_cannot_be_read_has_no_diff() {
        let git = git_with_status("", &["?? notes.md"]);

        let diff = diff(&git, &MemoryFileSystem::new(), folder(), "notes.md", "HEAD");

        assert_eq!(diff, None);
    }

    #[test]
    fn there_is_no_diff_where_git_gives_none() {
        let git = git_with_status("", &[" M src/main.rs"]);

        let diff = diff(
            &git,
            &MemoryFileSystem::new(),
            folder(),
            "src/main.rs",
            "HEAD",
        );

        assert_eq!(diff, None);
    }

    #[test]
    fn a_long_diff_is_shortened() {
        let mut git = git_with_status("", &[" M src/main.rs"]);
        git.answer(&DIFF_OF_MAIN, &"+".repeat(200_001));

        let diff = diff(
            &git,
            &MemoryFileSystem::new(),
            folder(),
            "src/main.rs",
            "HEAD",
        )
        .unwrap();

        assert!(diff.shortened);
        assert_eq!(diff.diff.len(), 200_000);
    }

    #[test]
    fn discarding_restores_a_changed_file_from_the_last_commit() {
        let mut git = git_with_status("", &[" M src/main.rs"]);
        git.answer(&RESTORE_MAIN, "");

        let discarded = discard(&git, folder(), "src/main.rs");

        assert_eq!(discarded, Ok(()));
        assert!(git.runs().contains(&owned(&RESTORE_MAIN)));
    }

    #[test]
    fn discarding_brings_a_deleted_file_back() {
        let mut git = git_with_status("", &[" D src/main.rs"]);
        git.answer(&RESTORE_MAIN, "");

        let discarded = discard(&git, folder(), "src/main.rs");

        assert_eq!(discarded, Ok(()));
        assert!(git.runs().contains(&owned(&RESTORE_MAIN)));
    }

    #[test]
    fn an_untracked_file_is_never_discarded() {
        let mut git = git_with_status("", &["?? src/main.rs"]);
        git.answer(&RESTORE_MAIN, "");

        let discarded = discard(&git, folder(), "src/main.rs");

        assert_eq!(discarded, Err(DiscardError::NothingToDiscard));
        assert!(!git.runs().contains(&owned(&RESTORE_MAIN)));
    }

    #[test]
    fn an_unchanged_file_is_not_restored() {
        let mut git = git_with_status("", &[]);
        git.answer(&RESTORE_MAIN, "");

        let discarded = discard(&git, folder(), "src/main.rs");

        assert_eq!(discarded, Err(DiscardError::NothingToDiscard));
        assert!(!git.runs().contains(&owned(&RESTORE_MAIN)));
    }

    #[test]
    fn says_so_when_git_does_not_restore_the_file() {
        let git = git_with_status("", &[" M src/main.rs"]);

        let discarded = discard(&git, folder(), "src/main.rs");

        assert_eq!(discarded, Err(DiscardError::GitFailed));
    }

    fn owned(arguments: &[&str]) -> Vec<String> {
        arguments.iter().map(ToString::to_string).collect()
    }
}
