//! The stashes of a folder's Git repository: which ones there are and what one of them holds.
//!
//! Git keeps stashes in its object store, so unlike the branch they cannot be read from a
//! file or two. Tower starts `git` for them, behind a trait so that tests need neither a
//! repository nor the program. Only `git stash list` and `git stash show` are ever run: Tower
//! looks at stashes and never changes them.
//!
//! The trait itself serves all of Tower. What changes a repository goes through
//! [`GitRunner::change`] (ADR 0016).

use std::collections::BTreeMap;
use std::io;
use std::path::Path;
use std::process::{Command, Output, Stdio};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use serde::Serialize;
use specta::Type;

use crate::git_process::{self, GitChange, GitEnding};

/// The most characters of a stash's diff that are shown. A stash can hold whole generated
/// files.
const DIFF_LIMIT: usize = 200_000;

/// Separates the fields of a line of the list. A character no message contains, so a message
/// may hold colons, pipes and tabs.
const FIELD_SEPARATOR: char = '\u{1f}';
/// One line per stash: when it was made and git's own description of it. The position is not
/// asked for, because git writes a date in its place if the user configured `log.date`.
const LIST_FORMAT: &str = "--format=%ct%x1f%gs";

/// How git starts the description of a stash the user gave no message.
const AUTOMATIC_PREFIX: &str = "WIP on ";
/// How git starts the description of a stash with a message.
const MESSAGE_PREFIX: &str = "On ";
/// What git writes in place of the branch if none was checked out.
const NO_BRANCH: &str = "(no branch)";

/// Starts `git` in a folder. Behind a trait so tests need no real repository.
pub trait GitRunner: Send + Sync {
    /// Runs `git <arguments>` in the folder and waits for it.
    ///
    /// # Errors
    ///
    /// Fails if `git` cannot be started, for instance because it is not installed.
    fn run(&self, folder: &Path, arguments: &[&str]) -> io::Result<GitOutput>;

    /// Like `run`, for what is no text: the bytes as Git gives them, or `None` if it failed.
    ///
    /// # Errors
    ///
    /// Fails if `git` cannot be started.
    fn run_bytes(&self, folder: &Path, arguments: &[&str]) -> io::Result<Option<Vec<u8>>>;

    /// Runs a `git` that changes the repository or talks to a remote, for at most `limit` and
    /// until `stop` is set.
    ///
    /// # Errors
    ///
    /// Fails if `git` cannot be started.
    fn change(
        &self,
        folder: &Path,
        arguments: &[&str],
        limit: Duration,
        stop: &AtomicBool,
    ) -> io::Result<GitChange>;
}

/// What a run of `git` gave back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GitOutput {
    /// Git ended without reporting an error.
    pub succeeded: bool,
    /// What git printed. Bytes that are no text become `�`.
    pub stdout: String,
}

/// The `git` program of the machine Tower runs on.
#[derive(Debug, Clone, Copy, Default)]
pub struct LocalGit;

impl LocalGit {
    fn start(folder: &Path, arguments: &[&str]) -> io::Result<Output> {
        // Nobody sits in front of this git: it must never wait for a pager, a password or
        // input, and it must not take locks that get in the way of the user's own git.
        Command::new("git")
            .arg("--no-pager")
            .args(arguments)
            .current_dir(folder)
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("GIT_OPTIONAL_LOCKS", "0")
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
    }
}

impl GitRunner for LocalGit {
    fn run(&self, folder: &Path, arguments: &[&str]) -> io::Result<GitOutput> {
        let output = Self::start(folder, arguments)?;

        Ok(GitOutput {
            succeeded: output.status.success(),
            stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
        })
    }

    fn run_bytes(&self, folder: &Path, arguments: &[&str]) -> io::Result<Option<Vec<u8>>> {
        let output = Self::start(folder, arguments)?;

        Ok(output.status.success().then_some(output.stdout))
    }

    fn change(
        &self,
        folder: &Path,
        arguments: &[&str],
        limit: Duration,
        stop: &AtomicBool,
    ) -> io::Result<GitChange> {
        // The user's own way to ssh, with their key or jump host, stays in use.
        let ssh = std::env::var("GIT_SSH_COMMAND")
            .ok()
            .or_else(|| {
                let set = self
                    .run(folder, &["config", "--get", "core.sshCommand"])
                    .ok()?;
                set.succeeded.then(|| set.stdout.trim_end().to_string())
            })
            .filter(|command| !command.is_empty())
            .unwrap_or_else(|| "ssh".to_string());

        git_process::run(folder, arguments, &ssh, limit, stop)
    }
}

/// A `git` that exists only in memory, for tests. It answers the argument lists it was told
/// about and fails for every other one, like git does for a command that does not work.
#[derive(Debug, Clone, Default)]
pub struct FakeGit {
    answers: BTreeMap<Vec<String>, String>,
    not_installed: bool,
    /// Every argument list it was run with, in order. Shared with its clones.
    runs: Arc<Mutex<Vec<Vec<String>>>>,
}

impl FakeGit {
    pub fn new() -> Self {
        Self::default()
    }

    /// A machine without `git`: every run fails to start.
    pub fn not_installed() -> Self {
        Self {
            not_installed: true,
            ..Self::default()
        }
    }

    /// Lets `git <arguments>` succeed and print the text, in every folder.
    pub fn answer(&mut self, arguments: &[&str], stdout: &str) {
        self.answers.insert(owned(arguments), stdout.to_string());
    }

    /// Every argument list `git` was run with so far, in order.
    pub fn runs(&self) -> Vec<Vec<String>> {
        self.runs
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

impl GitRunner for FakeGit {
    fn run(&self, _folder: &Path, arguments: &[&str]) -> io::Result<GitOutput> {
        if self.not_installed {
            return Err(io::Error::new(io::ErrorKind::NotFound, "git not found"));
        }
        self.runs
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(owned(arguments));

        let answer = self.answers.get(&owned(arguments));

        Ok(GitOutput {
            succeeded: answer.is_some(),
            stdout: answer.cloned().unwrap_or_default(),
        })
    }

    fn run_bytes(&self, folder: &Path, arguments: &[&str]) -> io::Result<Option<Vec<u8>>> {
        let output = self.run(folder, arguments)?;

        Ok(output.succeeded.then(|| output.stdout.into_bytes()))
    }

    fn change(
        &self,
        folder: &Path,
        arguments: &[&str],
        _limit: Duration,
        _stop: &AtomicBool,
    ) -> io::Result<GitChange> {
        let output = self.run(folder, arguments)?;

        Ok(GitChange {
            ending: if output.succeeded {
                GitEnding::Succeeded
            } else {
                GitEnding::Failed
            },
            stdout: output.stdout,
            stderr: String::new(),
        })
    }
}

fn owned(arguments: &[&str]) -> Vec<String> {
    arguments
        .iter()
        .map(|argument| (*argument).to_string())
        .collect()
}

/// One stash of a repository.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Stash {
    /// Its position in the list; 0 is the newest. `git` calls it `stash@{0}`.
    pub index: u32,
    /// The branch it was made on, if git's message says so.
    pub branch: Option<String>,
    /// What the user (or git) wrote about it, without the "On <branch>: " or
    /// "WIP on <branch>: " in front.
    pub message: String,
    /// When it was made, in seconds since 1970 (UTC). A whole number, so the UI gets a plain
    /// number.
    pub created_seconds: u32,
    /// The session of Claude Code that made it, if one did.
    pub origin: Option<StashOrigin>,
}

/// The session that made a stash.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct StashOrigin {
    pub session_id: String,
    /// The title of the session, if it has one.
    pub session_title: Option<String>,
}

/// What a stash holds.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct StashContent {
    /// The changes as a unified diff, including untracked files if git has them in the stash.
    pub diff: String,
    /// The diff was longer than Tower shows; its end is missing.
    pub shortened: bool,
}

/// The stashes of the folder's repository, newest first. Empty if the folder is in no
/// repository, or if git fails or is not installed: the folder then simply shows no stashes.
pub fn list(git: &dyn GitRunner, folder: &Path) -> Vec<Stash> {
    let Some(lines) = run(git, folder, &["stash", "list", LIST_FORMAT]) else {
        return Vec::new();
    };

    let mut stashes = Vec::new();
    // Git prints the stashes in their order, so the number of a line is the stash's
    // position. A line that cannot be read is left out, but still counts.
    for (position, line) in lines.lines().enumerate() {
        let Ok(index) = u32::try_from(position) else {
            break;
        };
        if let Some(stash) = parse(index, line) {
            stashes.push(stash);
        }
    }

    stashes
}

/// What the stash at this position holds. `None` if there is no such stash or git fails.
pub fn show(git: &dyn GitRunner, folder: &Path, index: u32) -> Option<StashContent> {
    let stash = format!("stash@{{{index}}}");
    // No colours and no diff program of the user's: Tower wants the plain diff.
    let with_untracked = [
        "stash",
        "show",
        "--patch",
        "--include-untracked",
        "--no-color",
        "--no-ext-diff",
        &stash,
    ];
    // A git older than 2.32 does not know `--include-untracked` and fails because of it.
    let tracked_only = [
        "stash",
        "show",
        "--patch",
        "--no-color",
        "--no-ext-diff",
        &stash,
    ];

    let diff = run(git, folder, &with_untracked).or_else(|| run(git, folder, &tracked_only))?;

    Some(shorten(diff))
}

/// What git printed, or `None` if it failed or could not be started.
fn run(git: &dyn GitRunner, folder: &Path, arguments: &[&str]) -> Option<String> {
    let output = git.run(folder, arguments).ok()?;

    output.succeeded.then_some(output.stdout)
}

/// Reads one line of the list: the time, the separator, git's description.
fn parse(index: u32, line: &str) -> Option<Stash> {
    let (created, description) = line.split_once(FIELD_SEPARATOR)?;
    let created_seconds = created.trim().parse().ok()?;
    let (branch, message) = split_description(description);

    Some(Stash {
        index,
        branch,
        message: message.to_string(),
        created_seconds,
        origin: None,
    })
}

/// Takes git's description apart: "WIP on main: 4f9d2c8 subject" or "On main: my message".
/// A description of another shape (git lets tools store their own) is the message as it is.
fn split_description(description: &str) -> (Option<String>, &str) {
    let rest = description
        .strip_prefix(AUTOMATIC_PREFIX)
        .or_else(|| description.strip_prefix(MESSAGE_PREFIX));

    // The name of a branch cannot contain a colon, so the first one ends it.
    let Some((branch, message)) = rest.and_then(|rest| rest.split_once(':')) else {
        return (None, description);
    };

    let branch = (branch != NO_BRANCH).then(|| branch.to_string());

    (branch, message.trim_start())
}

/// Cuts the diff after the most characters Tower shows, never inside a character.
pub(crate) fn shorten(mut diff: String) -> StashContent {
    let first_beyond = diff.char_indices().nth(DIFF_LIMIT);
    let shortened = first_beyond.is_some();

    if let Some((end, _)) = first_beyond {
        diff.truncate(end);
    }

    StashContent { diff, shortened }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LIST: [&str; 3] = ["stash", "list", "--format=%ct%x1f%gs"];
    const SHOW_NEWEST: [&str; 7] = [
        "stash",
        "show",
        "--patch",
        "--include-untracked",
        "--no-color",
        "--no-ext-diff",
        "stash@{0}",
    ];
    const SHOW_NEWEST_TRACKED_ONLY: [&str; 6] = [
        "stash",
        "show",
        "--patch",
        "--no-color",
        "--no-ext-diff",
        "stash@{0}",
    ];
    const DIFF: &str = "diff --git a/notes.txt b/notes.txt\n-old\n+new\n";

    fn folder() -> &'static Path {
        Path::new("/work/tower")
    }

    /// A git whose repository has these stashes, given as the lines `git stash list` prints.
    fn git_with_stashes(lines: &[&str]) -> FakeGit {
        let mut git = FakeGit::new();
        git.answer(&LIST, &lines.join("\n"));
        git
    }

    /// The one stash of a repository whose list is this line.
    fn only_stash(line: &str) -> Option<Stash> {
        list(&git_with_stashes(&[line]), folder()).pop()
    }

    #[test]
    fn lists_the_stashes_newest_first() {
        let git = git_with_stashes(&[
            "1700000200\u{1f}On main: try the new parser",
            "1700000100\u{1f}WIP on fix: 4f9d2c8 Add the list",
        ]);

        let stashes = list(&git, folder());

        assert_eq!(
            stashes,
            [
                Stash {
                    index: 0,
                    branch: Some("main".to_string()),
                    message: "try the new parser".to_string(),
                    created_seconds: 1_700_000_200,
                    origin: None,
                },
                Stash {
                    index: 1,
                    branch: Some("fix".to_string()),
                    message: "4f9d2c8 Add the list".to_string(),
                    created_seconds: 1_700_000_100,
                    origin: None,
                },
            ]
        );
    }

    #[test]
    fn keeps_the_commit_as_the_message_of_a_stash_without_one() {
        let stash = only_stash("1700000000\u{1f}WIP on main: 4f9d2c8 Add the list");

        let message = stash.map(|stash| stash.message);

        assert_eq!(message.as_deref(), Some("4f9d2c8 Add the list"));
    }

    #[test]
    fn reads_the_message_the_user_gave() {
        let stash = only_stash("1700000000\u{1f}On main: half a refactoring");

        let message = stash.map(|stash| stash.message);

        assert_eq!(message.as_deref(), Some("half a refactoring"));
    }

    #[test]
    fn keeps_the_slashes_in_the_name_of_a_branch() {
        let stash = only_stash("1700000000\u{1f}On feature/git/stashes: my message");

        let branch = stash.and_then(|stash| stash.branch);

        assert_eq!(branch.as_deref(), Some("feature/git/stashes"));
    }

    #[test]
    fn keeps_colons_and_pipes_in_a_message() {
        let stash = only_stash("1700000000\u{1f}On main: fix: a | b: c");

        let message = stash.map(|stash| stash.message);

        assert_eq!(message.as_deref(), Some("fix: a | b: c"));
    }

    #[test]
    fn has_no_branch_for_a_stash_made_without_one() {
        let stash = only_stash("1700000000\u{1f}WIP on (no branch): 4f9d2c8 Add the list");

        let branch = stash.map(|stash| stash.branch);

        assert_eq!(branch, Some(None));
    }

    #[test]
    fn takes_a_description_of_another_shape_as_the_message() {
        let stash = only_stash("1700000000\u{1f}autostash");

        let read = stash.map(|stash| (stash.branch, stash.message));

        assert_eq!(read, Some((None, "autostash".to_string())));
    }

    #[test]
    fn lists_nothing_for_a_repository_without_stashes() {
        let git = git_with_stashes(&[]);

        let stashes = list(&git, folder());

        assert_eq!(stashes, []);
    }

    #[test]
    fn lists_nothing_for_a_folder_that_is_no_repository() {
        let git = FakeGit::new();

        let stashes = list(&git, folder());

        assert_eq!(stashes, []);
    }

    #[test]
    fn lists_nothing_if_git_is_not_installed() {
        let git = FakeGit::not_installed();

        let stashes = list(&git, folder());

        assert_eq!(stashes, []);
    }

    #[test]
    fn skips_a_line_it_cannot_read() {
        let git = git_with_stashes(&[
            "1700000200\u{1f}On main: first",
            "not a stash",
            "1700000100\u{1f}On main: third",
        ]);

        let stashes = list(&git, folder());

        let messages: Vec<&str> = stashes.iter().map(|stash| stash.message.as_str()).collect();
        assert_eq!(messages, ["first", "third"]);
    }

    #[test]
    fn keeps_the_position_of_a_stash_after_a_line_it_cannot_read() {
        let git = git_with_stashes(&["not a stash", "1700000100\u{1f}On main: second"]);

        let stashes = list(&git, folder());

        let indexes: Vec<u32> = stashes.iter().map(|stash| stash.index).collect();
        assert_eq!(indexes, [1]);
    }

    #[test]
    fn shows_the_diff_of_a_stash() {
        let mut git = FakeGit::new();
        git.answer(&SHOW_NEWEST, DIFF);

        let content = show(&git, folder(), 0);

        assert_eq!(
            content,
            Some(StashContent {
                diff: DIFF.to_string(),
                shortened: false,
            })
        );
    }

    #[test]
    fn shows_the_diff_with_a_git_that_does_not_know_untracked_files_in_stashes() {
        let mut git = FakeGit::new();
        git.answer(&SHOW_NEWEST_TRACKED_ONLY, DIFF);

        let content = show(&git, folder(), 0);

        assert_eq!(content.map(|content| content.diff).as_deref(), Some(DIFF));
    }

    #[test]
    fn shows_nothing_for_a_stash_that_does_not_exist() {
        let mut git = FakeGit::new();
        git.answer(&SHOW_NEWEST, DIFF);

        let content = show(&git, folder(), 7);

        assert_eq!(content, None);
    }

    #[test]
    fn shows_nothing_if_git_is_not_installed() {
        let git = FakeGit::not_installed();

        let content = show(&git, folder(), 0);

        assert_eq!(content, None);
    }

    #[test]
    fn shortens_a_diff_that_is_longer_than_the_limit() {
        let mut git = FakeGit::new();
        git.answer(&SHOW_NEWEST, &"+".repeat(DIFF_LIMIT + 1));

        let content = show(&git, folder(), 0);

        assert_eq!(
            content,
            Some(StashContent {
                diff: "+".repeat(DIFF_LIMIT),
                shortened: true,
            })
        );
    }

    #[test]
    fn does_not_shorten_a_diff_that_is_exactly_as_long_as_the_limit() {
        let mut git = FakeGit::new();
        git.answer(&SHOW_NEWEST, &"+".repeat(DIFF_LIMIT));

        let content = show(&git, folder(), 0);

        assert_eq!(content.map(|content| content.shortened), Some(false));
    }

    #[test]
    fn counts_characters_and_not_bytes_when_it_shortens() {
        let mut git = FakeGit::new();
        // Each `ä` is two bytes: a cut by bytes would end after half as many, or inside one.
        git.answer(&SHOW_NEWEST, &"ä".repeat(DIFF_LIMIT + 1));

        let content = show(&git, folder(), 0);

        assert_eq!(
            content.map(|content| content.diff),
            Some("ä".repeat(DIFF_LIMIT))
        );
    }
}
