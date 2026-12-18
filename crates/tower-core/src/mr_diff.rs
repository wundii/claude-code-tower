//! The changes of a merge request, read from the Git objects on this machine (spec 0027, D1
//! to D9, C1, C2): which files, which commits, and the diff of one file over the whole file.

use std::collections::BTreeMap;
use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::file_view;
use crate::git_changes::{FileDiff, run};
use crate::git_log::pathspec;
use crate::git_stash::{GitRunner, shorten};

/// So many lines of context make a diff show the whole file (D3).
const WHOLE_FILE: &str = "--unified=1000000";
/// Files nobody reads line by line; they stand folded at the end (D1).
const LOCKFILES: &[&str] = &[
    "Cargo.lock",
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "composer.lock",
    "Gemfile.lock",
    "poetry.lock",
    "go.sum",
    "flake.lock",
];
const FIELD: char = '\u{1f}';

/// How a file changed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ReviewChange {
    Added,
    Removed,
    Renamed,
    Changed,
}

/// A file a merge request changes (D1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewFile {
    pub path: String,
    /// Where it was before, if it was renamed.
    pub old_path: Option<String>,
    pub change: ReviewChange,
    /// Lines added and removed; `None` for a file that is no text.
    pub added: Option<u32>,
    pub removed: Option<u32>,
    /// A lockfile or a file marked `linguist-generated`.
    pub generated: bool,
    /// The user marked it as seen, and it has not changed since (D6).
    pub seen: bool,
    /// It changed since the user's last review (D5, D6).
    pub new_since_review: bool,
}

/// A commit of a merge request (C1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewCommit {
    pub id: String,
    pub subject: String,
    pub author: String,
    /// When it was written, in seconds since 1970.
    pub at_seconds: u32,
    /// It came after the user's last review (C1).
    pub new_since_review: bool,
}

/// The changes of one commit of a merge request (C2).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommitChanges {
    /// The commit before it, which its changes are compared against.
    pub parent: String,
    pub files: Vec<ReviewFile>,
}

/// A diff of a review with the lines that are new since the user's last review (D5).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewDiff {
    pub diff: FileDiff,
    /// Numbers of lines in the new state that came after the last review.
    pub new_lines: Vec<u32>,
}

/// The commit both states share, the one GitLab and GitHub compare against (D2).
pub(crate) fn merge_base(
    git: &dyn GitRunner,
    folder: &Path,
    base: &str,
    head: &str,
) -> Option<String> {
    let found = run(git, folder, &["merge-base", base, head])?;
    let found = found.trim();
    (!found.is_empty()).then(|| found.to_string())
}

/// The files that differ from `base` to `head`, generated ones at the end.
pub(crate) fn files(git: &dyn GitRunner, folder: &Path, base: &str, head: &str) -> Vec<ReviewFile> {
    let Some(statuses) = run(
        git,
        folder,
        &["diff", "-M", "--name-status", "-z", base, head],
    ) else {
        return Vec::new();
    };
    let counts =
        run(git, folder, &["diff", "-M", "--numstat", "-z", base, head]).unwrap_or_default();
    let counts = numstat(&counts);

    let mut files = Vec::new();
    let mut fields = statuses.split('\0').filter(|field| !field.is_empty());
    while let Some(status) = fields.next() {
        let (change, old_path) = match status.chars().next() {
            Some('A') => (ReviewChange::Added, None),
            Some('D') => (ReviewChange::Removed, None),
            Some('R' | 'C') => (
                ReviewChange::Renamed,
                fields.next().map(ToString::to_string),
            ),
            _ => (ReviewChange::Changed, None),
        };
        let Some(path) = fields.next() else {
            break;
        };
        let (added, removed) = counts
            .iter()
            .find(|(counted, _, _)| counted == path)
            .map_or((None, None), |(_, added, removed)| (*added, *removed));
        files.push(ReviewFile {
            path: path.to_string(),
            old_path,
            change,
            added,
            removed,
            generated: false,
            seen: false,
            new_since_review: false,
        });
    }

    mark_generated(git, folder, head, &mut files);
    // Generated files last; otherwise Git's order, which is that of the paths.
    files.sort_by_key(|file| file.generated);
    files
}

/// Reads `git diff --numstat -z`: `added\tremoved\tpath\0`, for a rename
/// `added\tremoved\t\0old\0new\0`, `-` for a file that is no text.
fn numstat(text: &str) -> Vec<(String, Option<u32>, Option<u32>)> {
    let mut counted = Vec::new();
    let mut fields = text.split('\0');
    while let Some(field) = fields.next() {
        let mut parts = field.splitn(3, '\t');
        let (Some(added), Some(removed), Some(path)) = (parts.next(), parts.next(), parts.next())
        else {
            continue;
        };
        let path = if path.is_empty() {
            fields.next();
            fields.next().unwrap_or_default().to_string()
        } else {
            path.to_string()
        };
        counted.push((path, added.parse().ok(), removed.parse().ok()));
    }
    counted
}

fn mark_generated(git: &dyn GitRunner, folder: &Path, head: &str, files: &mut [ReviewFile]) {
    for file in files.iter_mut() {
        let name = file.path.rsplit('/').next().unwrap_or(&file.path);
        file.generated = LOCKFILES.contains(&name);
    }

    let source = format!("--source={head}");
    let mut arguments = vec![
        "check-attr",
        source.as_str(),
        "-z",
        "linguist-generated",
        "--",
    ];
    arguments.extend(files.iter().map(|file| file.path.as_str()));
    let Some(attributes) = run(git, folder, &arguments) else {
        return;
    };
    // `path\0linguist-generated\0value\0` for each path.
    let fields: Vec<&str> = attributes.split('\0').collect();
    for entry in fields.chunks(3) {
        let [path, _, value] = entry else {
            continue;
        };
        if matches!(*value, "set" | "true")
            && let Some(file) = files.iter_mut().find(|file| file.path == *path)
        {
            file.generated = true;
        }
    }
}

/// The commits from `base` to `head`, the newest first.
pub(crate) fn commits(
    git: &dyn GitRunner,
    folder: &Path,
    base: &str,
    head: &str,
) -> Vec<ReviewCommit> {
    let range = format!("{base}..{head}");
    let Some(text) = run(
        git,
        folder,
        &["log", "--format=%H%x1f%an%x1f%at%x1f%s", &range, "--"],
    ) else {
        return Vec::new();
    };
    text.lines()
        .filter_map(|line| {
            let mut fields = line.splitn(4, FIELD);
            Some(ReviewCommit {
                id: fields.next()?.to_string(),
                author: fields.next()?.to_string(),
                at_seconds: fields.next()?.parse().ok()?,
                subject: fields.next()?.to_string(),
                new_since_review: false,
            })
        })
        .collect()
}

/// The commit before `id`; `None` for the first commit of a history.
pub(crate) fn parent(git: &dyn GitRunner, folder: &Path, id: &str) -> Option<String> {
    let parent = format!("{id}^");
    let found = run(git, folder, &["rev-parse", "--verify", "-q", &parent])?;
    let found = found.trim();
    (!found.is_empty()).then(|| found.to_string())
}

/// The IDs of the commits from `old` to `new`.
pub(crate) fn commits_between(
    git: &dyn GitRunner,
    folder: &Path,
    old: &str,
    new: &str,
) -> Vec<String> {
    let range = format!("{old}..{new}");
    run(git, folder, &["rev-list", &range, "--"])
        .map_or_default(|text| text.lines().map(ToString::to_string).collect())
}

/// The paths that differ from `old` to `new`.
pub(crate) fn changed_paths(
    git: &dyn GitRunner,
    folder: &Path,
    old: &str,
    new: &str,
) -> Vec<String> {
    run(git, folder, &["diff", "--name-only", "-z", old, new, "--"]).map_or_default(|text| {
        text.split('\0')
            .filter(|path| !path.is_empty())
            .map(ToString::to_string)
            .collect()
    })
}

/// The blob of each of the paths in `head`, by path; a path that is gone there has none.
pub(crate) fn blobs(
    git: &dyn GitRunner,
    folder: &Path,
    head: &str,
    paths: &[&str],
) -> BTreeMap<String, String> {
    if paths.is_empty() {
        return BTreeMap::new();
    }
    let mut arguments = vec!["ls-tree", "-r", "-z", head, "--"];
    arguments.extend(paths.iter().copied());
    let Some(text) = run(git, folder, &arguments) else {
        return BTreeMap::new();
    };
    // `mode type blob\tpath\0` for each file.
    text.split('\0')
        .filter_map(|entry| {
            let (about, path) = entry.split_once('\t')?;
            let blob = about.split(' ').nth(2)?;
            Some((path.to_string(), blob.to_string()))
        })
        .collect()
}

/// The numbers of the lines a diff adds, in the new state.
pub(crate) fn added_lines(diff: &str) -> Vec<u32> {
    let mut added = Vec::new();
    let mut line = 0_u32;
    let mut in_section = false;
    for text in diff.lines() {
        if let Some(rest) = text.strip_prefix("@@ ") {
            in_section = true;
            line = rest
                .split(' ')
                .find_map(|part| part.strip_prefix('+'))
                .and_then(|place| place.split(',').next())
                .and_then(|start| start.parse().ok())
                .unwrap_or(0);
        } else if in_section && text.starts_with('+') {
            added.push(line);
            line += 1;
        } else if in_section && text.starts_with(' ') {
            line += 1;
        }
    }
    added
}

/// The diff of one file from `base` to `head` over the whole file (D3), without changes
/// that only touch blanks if asked (D8).
pub(crate) fn file_diff(
    git: &dyn GitRunner,
    folder: &Path,
    states: (&str, &str),
    file: (&str, Option<&str>),
    ignore_blanks: bool,
) -> Option<FileDiff> {
    let (base, head) = states;
    let (path, old_path) = file;
    let paths: Vec<String> = [Some(path), old_path]
        .into_iter()
        .flatten()
        .map(pathspec)
        .collect();
    let mut arguments = vec!["diff", "-M", "--no-color", "--no-ext-diff", WHOLE_FILE];
    if ignore_blanks {
        arguments.push("--ignore-all-space");
    }
    arguments.extend([base, head, "--"]);
    arguments.extend(paths.iter().map(String::as_str));
    let shown = shorten(run(git, folder, &arguments)?);

    Some(FileDiff {
        diff: shown.diff,
        language: file_view::language(Path::new(path)).to_string(),
        image: None,
        missing: false,
        shortened: shown.shortened,
        compared: true,
        edits: Vec::new(),
    })
}

#[cfg(test)]
pub(crate) mod tests {
    //! Against a real `git`, which alone shows that Tower asks the right things.

    use std::path::PathBuf;
    use std::process::Command;

    use super::*;
    use crate::git_stash::LocalGit;

    /// A repository in a new temporary folder.
    pub(crate) struct Repository(pub PathBuf);

    impl Repository {
        pub(crate) fn new(name: &str) -> Self {
            let folder = std::env::temp_dir().join(format!("tower-{name}-{}", std::process::id()));
            std::fs::remove_dir_all(&folder).ok();
            std::fs::create_dir_all(&folder).unwrap();
            let repository = Self(folder);
            repository.git(&["init", "-q", "-b", "main"]);
            repository.git(&["config", "user.name", "Ada"]);
            repository.git(&["config", "user.email", "ada@example.org"]);
            repository
        }

        pub(crate) fn git(&self, arguments: &[&str]) -> String {
            let output = Command::new("git")
                .args(arguments)
                .current_dir(&self.0)
                .env("GIT_COMMITTER_DATE", "2026-12-16T10:00:00Z")
                .env("GIT_AUTHOR_DATE", "2026-12-16T10:00:00Z")
                .output()
                .unwrap();
            assert!(
                output.status.success(),
                "{}",
                String::from_utf8_lossy(&output.stderr)
            );
            String::from_utf8(output.stdout).unwrap().trim().to_string()
        }

        pub(crate) fn write(&self, path: &str, text: &str) {
            let file = self.0.join(path);
            std::fs::create_dir_all(file.parent().unwrap()).unwrap();
            std::fs::write(file, text).unwrap();
        }

        pub(crate) fn commit(&self, message: &str) -> String {
            self.git(&["add", "-A"]);
            self.git(&["commit", "-q", "-m", message]);
            self.git(&["rev-parse", "HEAD"])
        }
    }

    impl Drop for Repository {
        fn drop(&mut self) {
            std::fs::remove_dir_all(&self.0).ok();
        }
    }

    /// `main` with two files, a branch `feature` that changes, adds, renames and locks.
    fn feature() -> (Repository, String, String) {
        let repository = Repository::new("mr-diff");
        repository.write("src/a.rs", "one\ntwo\nthree\nfour\nfive\nsix\nseven\n");
        repository.write("old.txt", "stays the same\nin every line\n");
        repository.write(".gitattributes", "gen/** linguist-generated\n");
        let base = repository.commit("base");
        repository.git(&["checkout", "-q", "-b", "feature"]);
        repository.write(
            "src/a.rs",
            "one\ntwo\nTHREE\nfour\nfive\nsix\nseven\neight\n",
        );
        repository.git(&["mv", "old.txt", "new.txt"]);
        repository.write("Cargo.lock", "lock\n");
        repository.write("gen/api.ts", "made\n");
        repository.commit("first");
        repository.write("b.md", "  spaced\n");
        let head = repository.commit("second");
        (repository, base, head)
    }

    #[test]
    fn lists_the_files_with_generated_ones_last() {
        let (repository, base, head) = feature();

        let files = files(&LocalGit, &repository.0, &base, &head);

        let names: Vec<(&str, ReviewChange, bool)> = files
            .iter()
            .map(|file| (file.path.as_str(), file.change, file.generated))
            .collect();
        assert_eq!(
            names,
            vec![
                ("b.md", ReviewChange::Added, false),
                ("new.txt", ReviewChange::Renamed, false),
                ("src/a.rs", ReviewChange::Changed, false),
                ("Cargo.lock", ReviewChange::Added, true),
                ("gen/api.ts", ReviewChange::Added, true),
            ]
        );
        let changed = &files[2];
        assert_eq!((changed.added, changed.removed), (Some(2), Some(1)));
        assert_eq!(files[1].old_path.as_deref(), Some("old.txt"));
    }

    #[test]
    fn lists_the_commits_newest_first() {
        let (repository, base, head) = feature();

        let commits = commits(&LocalGit, &repository.0, &base, &head);

        assert_eq!(
            commits
                .iter()
                .map(|commit| commit.subject.as_str())
                .collect::<Vec<_>>(),
            vec!["second", "first"]
        );
        assert_eq!(commits[0].author, "Ada");
        assert_eq!(commits[0].id, head);
    }

    #[test]
    fn the_diff_holds_the_whole_file() {
        let (repository, base, head) = feature();

        let diff = file_diff(
            &LocalGit,
            &repository.0,
            (&base, &head),
            ("src/a.rs", None),
            false,
        )
        .unwrap();

        assert!(diff.diff.contains("@@ -1,7 +1,8 @@"));
        assert!(diff.diff.contains(" one\n"));
        assert!(diff.diff.contains("+THREE\n"));
        assert_eq!(diff.language, "rust");
    }

    #[test]
    fn blanks_can_be_left_out() {
        let repository = Repository::new("mr-blanks");
        repository.write("a.txt", "x = 1\n");
        let base = repository.commit("base");
        repository.write("a.txt", "x  =  1\n");
        let head = repository.commit("spaces");

        let with = file_diff(
            &LocalGit,
            &repository.0,
            (&base, &head),
            ("a.txt", None),
            false,
        )
        .unwrap();
        let without = file_diff(
            &LocalGit,
            &repository.0,
            (&base, &head),
            ("a.txt", None),
            true,
        )
        .unwrap();

        assert!(with.diff.contains("+x  =  1"));
        assert!(!without.diff.contains("+x  =  1"));
    }

    #[test]
    fn finds_where_both_states_part() {
        let (repository, base, head) = feature();
        repository.git(&["checkout", "-q", "main"]);
        repository.write("later.txt", "on main\n");
        let main = repository.commit("later on main");

        assert_eq!(
            merge_base(&LocalGit, &repository.0, &main, &head),
            Some(base)
        );
    }

    #[test]
    fn added_lines_are_counted_in_the_new_state() {
        let diff = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,3 +1,4 @@\n one\n-two\n+TWO\n+zwei\n three\n@@ -10,2 +11,2 @@\n ten\n+eleven\n";

        assert_eq!(added_lines(diff), vec![2, 3, 12]);
    }

    #[test]
    fn since_a_review_only_what_came_after_counts() {
        let (repository, _, reviewed) = feature();
        repository.write(
            "src/a.rs",
            "zero\none\ntwo\nTHREE\nfour\nfive\nsix\nseven\neight\n",
        );
        let head = repository.commit("third");

        assert_eq!(
            commits_between(&LocalGit, &repository.0, &reviewed, &head),
            vec![head.clone()]
        );
        assert_eq!(
            changed_paths(&LocalGit, &repository.0, &reviewed, &head),
            vec!["src/a.rs".to_string()]
        );
        let since = file_diff(
            &LocalGit,
            &repository.0,
            (&reviewed, &head),
            ("src/a.rs", None),
            false,
        )
        .unwrap();
        assert_eq!(added_lines(&since.diff), vec![1]);
    }

    #[test]
    fn since_a_review_after_a_rebase_the_new_lines_still_count() {
        let (repository, base, reviewed) = feature();
        repository.git(&["checkout", "-q", "main"]);
        repository.write("main.txt", "on main\n");
        repository.commit("main moves on");
        repository.git(&["checkout", "-q", "feature"]);
        repository.git(&["rebase", "-q", "main"]);
        repository.write(
            "src/a.rs",
            "one\ntwo\nTHREE\nfour\nfive\nsix\nseven\neight\nnine\n",
        );
        let head = repository.commit("after rebase");

        let since = file_diff(
            &LocalGit,
            &repository.0,
            (&reviewed, &head),
            ("src/a.rs", None),
            false,
        )
        .unwrap();

        assert_eq!(added_lines(&since.diff), vec![9]);
        assert_ne!(
            merge_base(&LocalGit, &repository.0, "main", &head),
            Some(base)
        );
    }

    #[test]
    fn each_file_has_its_blob_and_a_commit_its_parent() {
        let (repository, _, head) = feature();

        let found = blobs(&LocalGit, &repository.0, &head, &["src/a.rs", "gone.txt"]);
        let parent = parent(&LocalGit, &repository.0, &head).unwrap();

        assert_eq!(
            found.get("src/a.rs"),
            Some(&repository.git(&["rev-parse", &format!("{head}:src/a.rs")]))
        );
        assert_eq!(found.get("gone.txt"), None);
        assert_eq!(parent, repository.git(&["rev-parse", &format!("{head}^")]));
    }
}
