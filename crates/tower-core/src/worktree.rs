//! A worktree the session made with `git worktree add`, and what changed in it since then
//! (spec 0034). Claude Code knows only the repository of the session and gives no diff for
//! another folder, so Tower reads it itself: after each tool call that is done and when the
//! session comes into view.
//!
//! Tower only reads here, it never changes the worktree (ADR 0016).

use std::path::{Component, Path, PathBuf};
use std::sync::Arc;

use serde::Serialize;
use specta::Type;

use crate::bash_changes::{BashChanges, ChangedFile, FileChange};
use crate::file_system::FileSystem;
use crate::file_view::language;
use crate::git_changes::{self, GitState};
use crate::git_stash::GitRunner;

/// How many files are named, as for the changes of a Bash command (BD4). Those beyond are
/// only counted.
const MOST_FILES: usize = 20;

/// The options of `git worktree add` that take a value as the next argument (E1).
const OPTIONS_WITH_VALUE: [&str; 3] = ["-b", "-B", "--reason"];
/// The options of `git` itself before its command that take a value as the next argument.
const GIT_OPTIONS_WITH_VALUE: [&str; 6] = [
    "-C",
    "-c",
    "--git-dir",
    "--work-tree",
    "--namespace",
    "--config-env",
];

/// A worktree the session made, with what changed in it, to be shown at the call that made it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Worktree {
    /// Its folder, from the root on.
    pub folder: String,
    /// What it was made from, as the command names it (a branch, a tag, a commit). `None` if
    /// the command names nothing.
    pub start: Option<String>,
    /// The files that differ from where it started, with their whole path in the worktree.
    pub changes: BashChanges,
    /// The lines that came and went in all named files.
    pub added: u32,
    pub removed: u32,
    /// When Tower read the files last, in seconds since 1970 (UTC). `None` if it never did.
    pub read_seconds: Option<u32>,
    /// The folder is gone. `changes` is what Tower read last.
    pub gone: bool,
}

impl Worktree {
    /// A worktree that was made and has not been read yet.
    pub fn made(call: &WorktreeCall) -> Self {
        Self {
            folder: call.folder.to_string_lossy().into_owned(),
            start: call.start.clone(),
            changes: BashChanges {
                files: Vec::new(),
                more: 0,
            },
            added: 0,
            removed: 0,
            read_seconds: None,
            gone: false,
        }
    }

    /// The same as `other`, but for the time each was read: a reading that finds nothing new
    /// leaves the card as it is (S2, K5).
    pub fn shows_the_same_as(&self, other: &Worktree) -> bool {
        let without_time = |worktree: &Worktree| Self {
            read_seconds: worktree.read_seconds.map(|_| 0),
            ..worktree.clone()
        };

        without_time(self) == without_time(other)
    }

    /// As it is after a reading.
    #[must_use]
    pub fn after(&self, reading: &Reading, now_seconds: u32) -> Self {
        let Some(changes) = &reading.changes else {
            // What was read last stays (S3).
            return Self {
                gone: true,
                ..self.clone()
            };
        };
        let sum = |count: fn(&ChangedFile) -> u32| {
            changes.files.iter().map(count).fold(0, u32::saturating_add)
        };

        Self {
            folder: self.folder.clone(),
            start: self.start.clone(),
            added: sum(|file| file.added),
            removed: sum(|file| file.removed),
            changes: changes.clone(),
            read_seconds: Some(now_seconds),
            gone: false,
        }
    }
}

/// What a command says about the worktree it makes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorktreeCall {
    /// Its folder. Relative only if the command names a relative one and the folder of the
    /// session is not known.
    pub folder: PathBuf,
    pub start: Option<String>,
}

/// The worktree a shell command makes with `git worktree add`, or `None` if it makes none.
/// A relative folder is taken from the folder `git -C` names, otherwise from `session_folder`
/// (E1, E2).
pub fn of_command(command: &str, session_folder: Option<&Path>) -> Option<WorktreeCall> {
    words_of(command)
        .split(|word| matches!(word, Word::Operator))
        .find_map(|part| {
            let words: Vec<&str> = part
                .iter()
                .filter_map(|word| match word {
                    Word::Text(text) => Some(text.as_str()),
                    Word::Operator => None,
                })
                .collect();
            of_git_call(&words, session_folder)
        })
}

/// A word of a shell command, or what parts it from the next command.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Word {
    Text(String),
    Operator,
}

/// Splits a command into words the way a shell would, for quotes and backslashes. `&&`, `||`,
/// `;`, `|`, `&` and a line break end a command.
fn words_of(command: &str) -> Vec<Word> {
    let mut words = Vec::new();
    let mut current: Option<String> = None;
    let mut characters = command.chars().peekable();

    while let Some(character) = characters.next() {
        match character {
            '\'' => {
                let word = current.get_or_insert_with(String::new);
                for quoted in characters.by_ref() {
                    if quoted == '\'' {
                        break;
                    }
                    word.push(quoted);
                }
            }
            '"' => {
                let word = current.get_or_insert_with(String::new);
                while let Some(quoted) = characters.next() {
                    match quoted {
                        '"' => break,
                        '\\' => {
                            if let Some(next) = characters.next() {
                                word.push(next);
                            }
                        }
                        _ => word.push(quoted),
                    }
                }
            }
            '\\' => {
                if let Some(next) = characters.next() {
                    current.get_or_insert_with(String::new).push(next);
                }
            }
            ';' | '&' | '|' | '\n' => {
                words.extend(current.take().map(Word::Text));
                // `&&` and `||` are one operator.
                if matches!(character, '&' | '|') && characters.peek() == Some(&character) {
                    characters.next();
                }
                words.push(Word::Operator);
            }
            blank if blank.is_whitespace() => words.extend(current.take().map(Word::Text)),
            other => current.get_or_insert_with(String::new).push(other),
        }
    }
    words.extend(current.take().map(Word::Text));

    words
}

/// Reads `git [options] worktree add [options] <folder> [<start>]` from the words of one
/// command. Words before `git`, like variables or `sudo`, are passed over.
fn of_git_call(words: &[&str], session_folder: Option<&Path>) -> Option<WorktreeCall> {
    let git_at = words
        .iter()
        .position(|word| *word == "git" || word.ends_with("/git"))?;
    let mut rest = words[git_at + 1..].iter().copied();

    // The options of git itself, up to its command.
    let mut base = session_folder.map(Path::to_path_buf);
    let command = loop {
        let word = rest.next()?;
        if !word.starts_with('-') {
            break word;
        }
        if !GIT_OPTIONS_WITH_VALUE.contains(&word) {
            continue;
        }
        let value = rest.next()?;
        if word == "-C" {
            base = Some(match base {
                Some(base) => base.join(value),
                None => PathBuf::from(value),
            });
        }
    };
    if command != "worktree" || rest.next()? != "add" {
        return None;
    }

    let mut arguments = Vec::new();
    let mut options_over = false;
    while let Some(word) = rest.next() {
        if options_over || !word.starts_with('-') || word == "-" {
            arguments.push(word);
        } else if word == "--" {
            options_over = true;
        } else if OPTIONS_WITH_VALUE.contains(&word) {
            rest.next();
        }
    }

    let folder = *arguments.first()?;
    if folder.starts_with('~') || folder.contains('$') {
        // Only the shell knows what that stands for.
        return None;
    }
    let folder = match base {
        Some(base) => base.join(folder),
        None => PathBuf::from(folder),
    };

    Some(WorktreeCall {
        folder: tidy(&folder),
        start: arguments.get(1).map(|start| (*start).to_string()),
    })
}

/// The folder without `.` and without a slash at its end, so two ways of writing it compare
/// equal.
fn tidy(folder: &Path) -> PathBuf {
    folder
        .components()
        .filter(|component| *component != Component::CurDir)
        .collect()
}

/// What one reading of a worktree found.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reading {
    /// The commit the worktree is compared with (S1). `None` if Git could not say.
    pub base: Option<String>,
    /// The files that differ from it. `None` if the folder is gone.
    pub changes: Option<BashChanges>,
}

/// Reads worktrees with Git. Holds what it needs from outside.
pub struct WorktreeReader {
    git: Arc<dyn GitRunner>,
    file_system: Arc<dyn FileSystem>,
}

impl WorktreeReader {
    pub fn new(git: Arc<dyn GitRunner>, file_system: Arc<dyn FileSystem>) -> Self {
        Self { git, file_system }
    }

    /// Which files of the worktree differ from where it started, committed or not, and new
    /// ones Git does not know. `base` is the commit found at an earlier reading; without it
    /// the start the command named is looked up, or the commit the worktree is at now.
    pub fn read(&self, folder: &Path, start: Option<&str>, base: Option<&str>) -> Reading {
        if !self.file_system.is_folder(folder) {
            return Reading {
                base: base.map(str::to_string),
                changes: None,
            };
        }
        let base = base
            .map(str::to_string)
            .or_else(|| self.commit_of(folder, start.unwrap_or("HEAD")));
        let Some(commit) = &base else {
            return Reading {
                base,
                changes: Some(BashChanges {
                    files: Vec::new(),
                    more: 0,
                }),
            };
        };

        let differing = git_changes::files_since(self.git.as_ref(), folder, commit);
        let more = differing.len().saturating_sub(MOST_FILES);
        let files = differing
            .into_iter()
            .take(MOST_FILES)
            .map(|(path, state)| self.changed_file(folder, &path, state, commit))
            .collect();

        Reading {
            base,
            changes: Some(BashChanges {
                files,
                more: u32::try_from(more).unwrap_or(u32::MAX),
            }),
        }
    }

    /// The commit a name stands for in the worktree.
    fn commit_of(&self, folder: &Path, name: &str) -> Option<String> {
        let wanted = format!("{name}^{{commit}}");
        let arguments = ["rev-parse", "--verify", "--quiet", wanted.as_str()];
        let found = git_changes::run(self.git.as_ref(), folder, &arguments)?;
        let commit = found.trim();

        (!commit.is_empty()).then(|| commit.to_string())
    }

    fn changed_file(
        &self,
        folder: &Path,
        path: &str,
        state: GitState,
        commit: &str,
    ) -> ChangedFile {
        let whole = folder.join(path);
        let found = git_changes::diff(
            self.git.as_ref(),
            self.file_system.as_ref(),
            folder,
            path,
            commit,
        );
        let sections = found.map_or_default(|found| sections_of(&found.diff));
        let lines = || sections.lines();
        let count =
            |sign: char| u32::try_from(lines().filter(|line| line.starts_with(sign)).count());

        ChangedFile {
            language: language(&whole).to_string(),
            path: whole.to_string_lossy().into_owned(),
            change: match state {
                GitState::Added | GitState::Untracked => FileChange::Created,
                GitState::Deleted => FileChange::Deleted,
                _ => FileChange::Edited,
            },
            added: count('+').unwrap_or(u32::MAX),
            removed: count('-').unwrap_or(u32::MAX),
            diff: (!sections.is_empty()).then_some(sections),
        }
    }
}

/// The sections of a diff of one file, without Git's header: the shape the changes of a Bash
/// command have. Empty if it has none, as for a binary file.
fn sections_of(diff: &str) -> String {
    let start = if diff.starts_with("@@") {
        Some(0)
    } else {
        diff.find("\n@@").map(|at| at + 1)
    };

    start.map_or_default(|at| diff[at..].to_string())
}

#[cfg(test)]
mod tests {
    use std::process::Command;

    use super::*;
    use crate::file_system::LocalFileSystem;
    use crate::git_stash::LocalGit;

    fn call(command: &str) -> Option<WorktreeCall> {
        of_command(command, Some(Path::new("/work/project")))
    }

    fn made(folder: &str, start: Option<&str>) -> WorktreeCall {
        WorktreeCall {
            folder: PathBuf::from(folder),
            start: start.map(str::to_string),
        }
    }

    #[test]
    fn the_folder_and_the_start_come_after_add_and_its_options() {
        let command = "git worktree add --detach /tmp/wt-kb-fix origin/docs-bmf-schlussrechnung";

        assert_eq!(
            call(command),
            Some(made(
                "/tmp/wt-kb-fix",
                Some("origin/docs-bmf-schlussrechnung")
            ))
        );
    }

    #[test]
    fn a_worktree_without_a_start_has_none() {
        assert_eq!(call("git worktree add /tmp/a"), Some(made("/tmp/a", None)));
    }

    #[test]
    fn the_name_of_a_new_branch_is_no_folder() {
        assert_eq!(
            call("git worktree add -b fix-it /tmp/a main"),
            Some(made("/tmp/a", Some("main")))
        );
        assert_eq!(
            call("git worktree add -f --lock --reason 'in use' -B x /tmp/a"),
            Some(made("/tmp/a", None))
        );
    }

    #[test]
    fn a_relative_folder_is_taken_from_the_session_or_from_git_c() {
        assert_eq!(
            call("git worktree add ../wt"),
            Some(made("/work/project/../wt", None))
        );
        assert_eq!(
            call("git -C sub worktree add wt"),
            Some(made("/work/project/sub/wt", None))
        );
        assert_eq!(
            call("git -C /repo -c core.x=1 worktree add ./wt/"),
            Some(made("/repo/wt", None))
        );
    }

    #[test]
    fn quotes_and_backslashes_hold_a_word_together() {
        assert_eq!(
            call(r#"git worktree add "/tmp/my tree" 'origin/a b'"#),
            Some(made("/tmp/my tree", Some("origin/a b")))
        );
        assert_eq!(
            call(r"git worktree add /tmp/my\ tree"),
            Some(made("/tmp/my tree", None))
        );
    }

    #[test]
    fn in_a_chain_only_the_part_with_the_worktree_counts() {
        let command = "git fetch -q origin x && git worktree add --detach /tmp/wt origin/x && cd /tmp/wt && git status";

        assert_eq!(call(command), Some(made("/tmp/wt", Some("origin/x"))));
        assert_eq!(
            call("cd /tmp; git worktree add wt | cat"),
            Some(made("/work/project/wt", None))
        );
    }

    #[test]
    fn a_command_that_makes_no_worktree_has_none() {
        assert_eq!(call("git worktree list"), None);
        assert_eq!(call("git worktree remove /tmp/wt"), None);
        assert_eq!(call("echo git worktree"), None);
        assert_eq!(call("git status && ls /tmp"), None);
        assert_eq!(call("git worktree add"), None);
        assert_eq!(call("git worktree add $HOME/wt"), None);
    }

    #[test]
    fn without_the_session_folder_a_relative_folder_stays_relative() {
        assert_eq!(
            of_command("git worktree add wt", None),
            Some(made("wt", None))
        );
    }

    #[test]
    fn the_header_of_a_diff_is_left_out() {
        let diff = "diff --git a/x b/x\nindex 1..2 100644\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n";

        assert_eq!(sections_of(diff), "@@ -1 +1 @@\n-a\n+b\n");
        assert_eq!(sections_of("Binary files a/x and b/x differ\n"), "");
    }

    /// A repository with a worktree in a temporary folder.
    struct Place(PathBuf);

    impl Drop for Place {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    impl Place {
        fn new(name: &str) -> Self {
            let folder =
                std::env::temp_dir().join(format!("tower-worktree-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&folder);
            std::fs::create_dir_all(folder.join("repo")).unwrap();
            let place = Self(folder);
            place.git("repo", &["init", "-q", "-b", "main"]);
            place.write("repo/a.md", "eins\nzwei\n");
            place.write("repo/b.md", "bleibt\n");
            place.git("repo", &["add", "-A"]);
            place.git("repo", &["commit", "-q", "-m", "start"]);
            place.git(
                "repo",
                &["worktree", "add", "-q", "--detach", "../wt", "main"],
            );
            place
        }

        fn git(&self, folder: &str, arguments: &[&str]) -> String {
            let done = Command::new("git")
                .current_dir(self.0.join(folder))
                .args(["-c", "user.name=Ada", "-c", "user.email=ada@x.org"])
                .args(arguments)
                .env("GIT_CONFIG_GLOBAL", "/dev/null")
                .output()
                .unwrap();
            assert!(done.status.success(), "{arguments:?}: {done:?}");
            String::from_utf8(done.stdout).unwrap().trim().to_string()
        }

        fn write(&self, file: &str, text: &str) {
            std::fs::write(self.0.join(file), text).unwrap();
        }

        fn worktree(&self) -> PathBuf {
            self.0.join("wt")
        }

        fn read(&self, start: Option<&str>, base: Option<&str>) -> Reading {
            let reader = WorktreeReader::new(Arc::new(LocalGit), Arc::new(LocalFileSystem));
            reader.read(&self.worktree(), start, base)
        }
    }

    #[test]
    fn a_new_worktree_has_no_changes_and_starts_at_its_start() {
        let place = Place::new("fresh");

        let reading = place.read(Some("main"), None);

        assert_eq!(
            reading.base,
            Some(place.git("repo", &["rev-parse", "main"]))
        );
        assert_eq!(reading.changes.unwrap().files, []);
    }

    #[test]
    fn committed_uncommitted_and_new_files_all_differ_from_the_start() {
        let place = Place::new("changed");
        let start = place.git("repo", &["rev-parse", "main"]);
        place.write("wt/a.md", "eins\nZWEI\n");
        place.git("wt", &["commit", "-q", "-am", "a"]);
        std::fs::remove_file(place.0.join("wt/b.md")).unwrap();
        place.write("wt/neu.md", "neu\n");

        let reading = place.read(None, Some(&start));

        let changes = reading.changes.unwrap();
        let wt = place.worktree();
        let files: Vec<_> = changes
            .files
            .iter()
            .map(|file| (file.path.clone(), file.change, file.added, file.removed))
            .collect();
        assert_eq!(
            files,
            [
                (
                    wt.join("a.md").display().to_string(),
                    FileChange::Edited,
                    1,
                    1
                ),
                (
                    wt.join("b.md").display().to_string(),
                    FileChange::Deleted,
                    0,
                    1
                ),
                (
                    wt.join("neu.md").display().to_string(),
                    FileChange::Created,
                    1,
                    0
                ),
            ]
        );
        assert_eq!(
            changes.files[0].diff.as_deref(),
            Some("@@ -1,2 +1,2 @@\n eins\n-zwei\n+ZWEI\n")
        );
        assert_eq!(changes.files[0].language, "markdown");
    }

    #[test]
    fn without_a_start_the_commit_at_the_first_reading_is_the_base() {
        let place = Place::new("head");
        let head = place.git("wt", &["rev-parse", "HEAD"]);

        let reading = place.read(None, None);

        assert_eq!(reading.base, Some(head));
    }

    #[test]
    fn a_worktree_that_is_gone_has_no_changes() {
        let place = Place::new("gone");
        place.git("repo", &["worktree", "remove", "--force", "../wt"]);

        let reading = place.read(Some("main"), Some("abc"));

        assert_eq!(reading.changes, None);
        assert_eq!(reading.base.as_deref(), Some("abc"));
    }

    #[test]
    fn a_worktree_that_is_gone_keeps_what_was_read_last() {
        let read = Worktree::made(&WorktreeCall {
            folder: PathBuf::from("/tmp/wt"),
            start: None,
        })
        .after(
            &Reading {
                base: None,
                changes: Some(BashChanges {
                    files: vec![ChangedFile {
                        path: "/tmp/wt/a".to_string(),
                        change: FileChange::Edited,
                        language: String::new(),
                        diff: None,
                        added: 2,
                        removed: 1,
                    }],
                    more: 0,
                }),
            },
            100,
        );

        let gone = read.after(
            &Reading {
                base: None,
                changes: None,
            },
            200,
        );

        assert!(gone.gone);
        assert_eq!(gone.read_seconds, Some(100));
        assert_eq!((gone.added, gone.removed), (2, 1));
        assert_eq!(gone.changes, read.changes);
    }

    #[test]
    fn a_reading_without_news_shows_the_same() {
        let made = Worktree::made(&WorktreeCall {
            folder: PathBuf::from("/tmp/wt"),
            start: None,
        });
        let empty = Reading {
            base: None,
            changes: Some(BashChanges {
                files: Vec::new(),
                more: 0,
            }),
        };

        let first = made.after(&empty, 100);
        let second = first.after(&empty, 200);

        assert!(second.shows_the_same_as(&first));
        assert!(!first.shows_the_same_as(&made));
    }
}
