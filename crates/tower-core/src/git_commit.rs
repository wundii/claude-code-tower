//! What a commit holds: its whole message, who wrote it, which files it changed and how
//! (spec 0021, C1 to C6). Several commits are shown as one change, from before the oldest to
//! the newest. Only reads.

use std::collections::HashMap;
use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::file_view;
use crate::git_changes::{FileDiff, GitState, run};
use crate::git_log::{is_id, pathspec};
use crate::git_refs::FIELD;
use crate::git_stash::{GitRunner, shorten};

const FORMAT: &str = "--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%cn%x1f%ce%x1f%ct%x1f%B";
/// The tree without files, which Git knows without it being there: what the first commit of
/// a repository is compared with.
const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
/// A picture larger than this is not shown.
const PICTURE_LIMIT: usize = 20_000_000;

/// Who did something and when.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Signature {
    pub name: String,
    pub email: String,
    /// In seconds since 1970.
    pub at_seconds: u32,
}

/// A file a commit changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommitFile {
    /// From the top of the repository on.
    pub path: String,
    /// The path before, if the file was renamed.
    pub before: Option<String>,
    pub state: GitState,
    /// How many lines came and went; `None` if the file is no text.
    pub added: Option<u32>,
    pub removed: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetail {
    pub id: String,
    pub parents: Vec<String>,
    pub author: Signature,
    /// Who made the commit, if that is someone else or was at another time.
    pub committer: Option<Signature>,
    pub message: String,
    /// The branches and tags that hold it, as Git shortens their names.
    pub branches: Vec<String>,
    pub files: Vec<CommitFile>,
}

/// A commit by its id. `None` if there is none.
pub fn detail(git: &dyn GitRunner, folder: &Path, id: &str) -> Option<CommitDetail> {
    if !is_id(id) {
        return None;
    }
    let text = run(
        git,
        folder,
        &["show", "-s", "--no-show-signature", FORMAT, id],
    )?;
    let mut fields = text.splitn(9, FIELD);
    let mut next = || fields.next().map(str::to_string);

    let full_id = next()?;
    let parents = next()?.split_whitespace().map(str::to_string).collect();
    let mut signature = || {
        Some(Signature {
            name: next()?,
            email: next()?,
            at_seconds: next()?.parse().unwrap_or_default(),
        })
    };
    let author = signature()?;
    let committer = signature().filter(|committer| *committer != author);
    let message = next()?.trim_end().to_string();

    Some(CommitDetail {
        files: files(git, folder, id, id)?,
        branches: branches_with(git, folder, &full_id),
        id: full_id,
        parents,
        author,
        committer,
        message,
    })
}

fn branches_with(git: &dyn GitRunner, folder: &Path, id: &str) -> Vec<String> {
    let contains = format!("--contains={id}");
    run(
        git,
        folder,
        &[
            "for-each-ref",
            "--format=%(if)%(symref)%(then)%(else)%(refname:short)%(end)",
            &contains,
            "refs/heads/",
            "refs/remotes/",
            "refs/tags/",
        ],
    )
    .unwrap_or_default()
    .lines()
    .filter(|name| !name.is_empty())
    .map(str::to_string)
    .collect()
}

/// The files that differ between what was before the oldest commit and the newest one. Both
/// may be the same. A merge is compared with its first parent.
pub fn files(
    git: &dyn GitRunner,
    folder: &Path,
    oldest: &str,
    newest: &str,
) -> Option<Vec<CommitFile>> {
    let base = before(git, folder, oldest, newest)?;
    let changes = run(
        git,
        folder,
        &[
            "diff",
            "--raw",
            "--numstat",
            "-M",
            "-z",
            &base,
            newest,
            "--",
        ],
    )?;

    Some(parse_files(&changes))
}

/// How one of these files differs. `before` is its path before a renaming.
pub fn diff(
    git: &dyn GitRunner,
    folder: &Path,
    oldest: &str,
    newest: &str,
    path: &str,
    path_before: Option<&str>,
) -> Option<FileDiff> {
    let base = before(git, folder, oldest, newest)?;
    let paths: Vec<String> = [Some(path), path_before]
        .into_iter()
        .flatten()
        .map(pathspec)
        .collect();
    let mut arguments = vec![
        "diff",
        "-M",
        "--no-color",
        "--no-ext-diff",
        &base,
        newest,
        "--",
    ];
    arguments.extend(paths.iter().map(String::as_str));
    let shown = shorten(run(git, folder, &arguments)?);

    Some(FileDiff {
        diff: shown.diff,
        language: file_view::language(Path::new(path)).to_string(),
        image: picture(git, folder, newest, path),
        missing: false,
        shortened: shown.shortened,
        compared: true,
        edits: Vec::new(),
    })
}

/// The commit or tree before the oldest one. `None` if one of both is no commit's id.
fn before(git: &dyn GitRunner, folder: &Path, oldest: &str, newest: &str) -> Option<String> {
    if !is_id(oldest) || !is_id(newest) {
        return None;
    }
    let parent = run(
        git,
        folder,
        &["rev-parse", "--verify", "-q", &format!("{oldest}^1")],
    );

    Some(parent.map_or_else(
        || EMPTY_TREE.to_string(),
        |parent| parent.trim().to_string(),
    ))
}

/// The picture as the commit holds it, if the file is one that is no text.
fn picture(git: &dyn GitRunner, folder: &Path, commit: &str, path: &str) -> Option<String> {
    let file = Path::new(path);
    if !file_view::is_picture(file) || file_view::is_svg(file) {
        return None;
    }
    let bytes = git
        .run_bytes(folder, &["cat-file", "blob", &format!("{commit}:{path}")])
        .ok()??;

    (bytes.len() <= PICTURE_LIMIT)
        .then(|| file_view::picture_url(file, &bytes))
        .flatten()
}

/// Reads what `git diff --raw --numstat -z` prints: an entry per file that begins with a
/// colon, then one per file with its lines.
fn parse_files(changes: &str) -> Vec<CommitFile> {
    let mut fields = changes.split('\0').peekable();
    let mut files = Vec::new();

    while let Some(entry) = fields.next_if(|field| field.starts_with(':')) {
        let letter = entry
            .rsplit(' ')
            .next()
            .and_then(|state| state.chars().next());
        let Some(first) = fields.next() else { break };
        let (before, path) = match letter {
            Some('R' | 'C') => {
                let Some(path) = fields.next() else { break };
                (Some(first), path)
            }
            _ => (None, first),
        };
        files.push(CommitFile {
            path: path.to_string(),
            before: before.filter(|_| letter == Some('R')).map(str::to_string),
            state: match letter {
                Some('A' | 'C') => GitState::Added,
                Some('D') => GitState::Deleted,
                _ => GitState::Modified,
            },
            added: None,
            removed: None,
        });
    }

    let mut lines: HashMap<String, (Option<u32>, Option<u32>)> = HashMap::new();
    while let Some(entry) = fields.next() {
        let mut parts = entry.splitn(3, '\t');
        let (Some(added), Some(removed), Some(path)) = (parts.next(), parts.next(), parts.next())
        else {
            continue;
        };
        // A renamed file has no path here; its two paths follow.
        let path = if path.is_empty() {
            fields.next();
            fields.next().unwrap_or_default()
        } else {
            path
        };
        lines.insert(path.to_string(), (added.parse().ok(), removed.parse().ok()));
    }
    for file in &mut files {
        if let Some((added, removed)) = lines.get(&file.path) {
            file.added = *added;
            file.removed = *removed;
        }
    }

    files
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git_stash::FakeGit;

    fn folder() -> &'static Path {
        Path::new("/work/tower")
    }

    /// A `git` in which `bbb` follows `aaa`, with the files it changed.
    fn git(changes: &str) -> FakeGit {
        let mut git = FakeGit::new();
        git.answer(&["rev-parse", "--verify", "-q", "bbb^1"], "aaa\n");
        git.answer(
            &["diff", "--raw", "--numstat", "-M", "-z", "aaa", "bbb", "--"],
            changes,
        );
        git
    }

    #[test]
    fn reads_the_files_with_their_state_and_lines() {
        let git = git(
            ":100644 100644 1 2 M\0src/a.rs\0:000000 100644 0 3 A\0bild.png\0:100644 100644 4 5 R090\0alt.md\0neu.md\0:100644 000000 6 0 D\0weg.txt\0\
             2\t1\tsrc/a.rs\0-\t-\tbild.png\x001\t0\t\0alt.md\0neu.md\x000\t7\tweg.txt\0",
        );

        let files = files(&git, folder(), "bbb", "bbb").unwrap();

        let seen: Vec<_> = files
            .iter()
            .map(|file| {
                (
                    file.path.as_str(),
                    file.before.as_deref(),
                    file.state,
                    file.added,
                    file.removed,
                )
            })
            .collect();
        assert_eq!(
            seen,
            [
                ("src/a.rs", None, GitState::Modified, Some(2), Some(1)),
                ("bild.png", None, GitState::Added, None, None),
                (
                    "neu.md",
                    Some("alt.md"),
                    GitState::Modified,
                    Some(1),
                    Some(0)
                ),
                ("weg.txt", None, GitState::Deleted, Some(0), Some(7)),
            ]
        );
    }

    #[test]
    fn tells_the_committer_only_if_it_is_not_the_author() {
        let mut git = git("");
        let commit = |committer: &str| {
            format!("bbb|aaa|Ada|ada@x.org|100|{committer}|Titel\n\nText\n\n")
                .replace('|', "\u{1f}")
        };
        let show = ["show", "-s", "--no-show-signature", FORMAT, "bbb"];

        git.answer(&show, &commit("Ada|ada@x.org|100"));
        let own = detail(&git, folder(), "bbb").unwrap();
        git.answer(&show, &commit("Bob|bob@x.org|200"));
        let other = detail(&git, folder(), "bbb").unwrap();

        assert_eq!(own.message, "Titel\n\nText");
        assert_eq!(own.parents, ["aaa"]);
        assert_eq!(own.committer, None);
        assert_eq!(other.committer.unwrap().name, "Bob");
    }

    #[test]
    fn the_first_commit_is_compared_with_nothing() {
        let mut git = FakeGit::new();
        git.answer(
            &[
                "diff",
                "--raw",
                "--numstat",
                "-M",
                "-z",
                EMPTY_TREE,
                "aaa",
                "--",
            ],
            ":000000 100644 0 1 A\0a.txt\x001\t0\ta.txt\0",
        );

        assert_eq!(files(&git, folder(), "aaa", "aaa").unwrap().len(), 1);
    }

    #[test]
    fn shows_how_a_renamed_file_differs_and_a_picture_as_it_was() {
        let mut git = git("");
        let diff_of = |git: &mut FakeGit, paths: &[&str], text: &str| {
            let start = [
                "diff",
                "-M",
                "--no-color",
                "--no-ext-diff",
                "aaa",
                "bbb",
                "--",
            ];
            git.answer(&[&start, paths].concat(), text);
        };
        diff_of(
            &mut git,
            &[":(top,literal)neu.rs", ":(top,literal)alt.rs"],
            "-a\n+b\n",
        );
        diff_of(
            &mut git,
            &[":(top,literal)bild.png"],
            "Binary files differ\n",
        );
        git.answer(&["cat-file", "blob", "bbb:bild.png"], "Man");

        let renamed = diff(&git, folder(), "bbb", "bbb", "neu.rs", Some("alt.rs")).unwrap();
        let picture = diff(&git, folder(), "bbb", "bbb", "bild.png", None).unwrap();

        assert_eq!(renamed.diff, "-a\n+b\n");
        assert_eq!(renamed.language, "rust");
        assert_eq!(renamed.image, None);
        assert_eq!(picture.image.as_deref(), Some("data:image/png;base64,TWFu"));
    }

    #[test]
    fn what_is_no_id_never_reaches_git() {
        let git = FakeGit::new();

        assert_eq!(detail(&git, folder(), "--output=x"), None);
        assert_eq!(files(&git, folder(), "HEAD", "bbb"), None);
        assert_eq!(git.runs(), [] as [Vec<String>; 0]);
    }
}
