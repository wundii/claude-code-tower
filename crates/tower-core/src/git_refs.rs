//! The branches and tags of a repository, what is checked out, and which commits have not
//! gone out yet or have not come in (spec 0021, B1 to B4 and L4).

use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::git_changes::run;
use crate::git_remote;
use crate::git_stash::GitRunner;

/// Separates the fields Git prints; no name or message holds it.
pub(crate) const FIELD: char = '\u{1f}';
const FORMAT: &str = "--format=%(refname)%1f%(objectname)%1f%(*objectname)%1f%(HEAD)%1f%(upstream)%1f%(upstream:track,nobracket)%1f%(symref)";
/// So many commits at most are marked as not pushed or as only on a remote.
const MARKED: &str = "5000";

const LOCAL: &str = "refs/heads/";
const REMOTE: &str = "refs/remotes/";
const TAG: &str = "refs/tags/";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum GitRefKind {
    Local,
    Remote,
    Tag,
}

/// A branch or a tag.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitRef {
    /// The name Git tells it apart by, such as `refs/heads/main`.
    pub id: String,
    pub kind: GitRefKind,
    /// The name without its kind, and for a branch of a remote without that one.
    pub name: String,
    /// The remote of a remote branch, such as `origin`.
    pub remote: Option<String>,
    /// The commit it points to, for a tag the one it marks.
    pub commit: String,
    /// The branch is checked out.
    pub current: bool,
    /// The id of the branch this one follows.
    pub upstream: Option<String>,
    /// How many commits it has that the upstream lacks, and the other way round, as of the
    /// last fetch.
    pub ahead: u32,
    pub behind: u32,
}

/// The branches and tags of a repository.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitRefs {
    /// The folder the repository starts at. The paths of its files are given from there on.
    pub root: String,
    /// The commit that is checked out. `None` before the first commit.
    pub head: Option<String>,
    pub refs: Vec<GitRef>,
    /// The commits of the checked out branch that are on no remote. Empty without remotes.
    pub unpushed: Vec<String>,
    /// The commits that are only on remote branches.
    pub remote_only: Vec<String>,
    pub remotes: Vec<String>,
    /// When something was fetched last, in seconds since 1970. `None` if nothing was yet.
    pub fetched_seconds: Option<u32>,
}

/// Reads the branches and tags. `None` if the folder is in no repository or Git fails.
pub fn refs(git: &dyn GitRunner, folder: &Path) -> Option<GitRefs> {
    let root = run(git, folder, &["rev-parse", "--show-toplevel"])?;
    let lines = run(git, folder, &["for-each-ref", FORMAT, LOCAL, REMOTE, TAG])?;
    let refs: Vec<GitRef> = lines.lines().filter_map(parse).collect();
    let head = run(git, folder, &["rev-parse", "--verify", "-q", "HEAD"])
        .map(|id| id.trim().to_string())
        .filter(|id| !id.is_empty());

    let has_remotes = refs.iter().any(|found| found.kind == GitRefKind::Remote);
    let commits = |arguments: &[&str]| {
        if !has_remotes {
            return Vec::new();
        }
        let all = [&["rev-list", "-n", MARKED], arguments].concat();
        run(git, folder, &all).map_or_default(|ids| ids.lines().map(str::to_string).collect())
    };
    let unpushed = if head.is_some() {
        commits(&["HEAD", "--not", "--remotes"])
    } else {
        Vec::new()
    };

    Some(GitRefs {
        root: root.trim_end_matches('\n').to_string(),
        unpushed,
        remote_only: commits(&["--remotes", "--not", "--branches"]),
        head,
        refs,
        remotes: git_remote::remotes(git, folder),
        fetched_seconds: None,
    })
}

/// How far what is checked out is from the remotes, as of the last fetch.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RemoteDistance {
    /// The commits of the upstream the branch lacks: what a pull would bring in.
    pub to_pull: u32,
    /// The commits on no remote yet: what a push would take out.
    pub to_push: u32,
}

/// How far what is checked out is from the remotes. Nothing to pull without an upstream,
/// nothing to push without a branch of a remote, since then nothing can be told.
pub fn distance(git: &dyn GitRunner, folder: &Path) -> RemoteDistance {
    let number = |arguments: &[&str]| {
        run(git, folder, arguments)
            .and_then(|count| count.trim().parse().ok())
            .unwrap_or_default()
    };
    let on_remote = ["for-each-ref", "--count=1", "--format=x", REMOTE];
    if run(git, folder, &on_remote).is_none_or(|found| found.trim().is_empty()) {
        return RemoteDistance::default();
    }

    RemoteDistance {
        to_pull: number(&["rev-list", "--count", "HEAD..@{upstream}"]),
        to_push: number(&["rev-list", "--count", "HEAD", "--not", "--remotes"]),
    }
}

fn parse(line: &str) -> Option<GitRef> {
    let fields: Vec<&str> = line.split(FIELD).collect();
    let [id, object, marked, checked_out, upstream, track, points_to] = fields[..] else {
        return None;
    };
    // `origin/HEAD` is only another name of a branch.
    if !points_to.is_empty() {
        return None;
    }

    let (kind, name, remote) = if let Some(name) = id.strip_prefix(LOCAL) {
        (GitRefKind::Local, name, None)
    } else if let Some(name) = id.strip_prefix(REMOTE) {
        let (remote, name) = name.split_once('/')?;
        (GitRefKind::Remote, name, Some(remote.to_string()))
    } else {
        (GitRefKind::Tag, id.strip_prefix(TAG)?, None)
    };
    let gone = track == "gone";

    Some(GitRef {
        id: id.to_string(),
        kind,
        name: name.to_string(),
        remote,
        commit: if marked.is_empty() { object } else { marked }.to_string(),
        current: checked_out == "*",
        upstream: (!upstream.is_empty() && !gone).then(|| upstream.to_string()),
        ahead: count(track, "ahead "),
        behind: count(track, "behind "),
    })
}

/// The number behind a word in `ahead 2, behind 1`.
fn count(track: &str, word: &str) -> u32 {
    track
        .split(", ")
        .find_map(|part| part.strip_prefix(word)?.parse().ok())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git_stash::FakeGit;

    fn git(lines: &[&str]) -> FakeGit {
        let mut git = FakeGit::new();
        git.answer(&["rev-parse", "--show-toplevel"], "/work/tower\n");
        git.answer(&["rev-parse", "--verify", "-q", "HEAD"], "aaa\n");
        git.answer(
            &["for-each-ref", FORMAT, LOCAL, REMOTE, TAG],
            &lines.join("\n").replace('|', "\u{1f}"),
        );
        git
    }

    #[test]
    fn reads_branches_with_their_upstream_and_tags_with_their_commit() {
        let mut git = git(&[
            "refs/heads/feature/a|aaa||*|refs/remotes/origin/feature/a|ahead 2, behind 1|",
            "refs/heads/old|bbb|| |refs/remotes/origin/old|gone|",
            "refs/remotes/origin/HEAD|ccc|| ||| refs/remotes/origin/main",
            "refs/remotes/origin/main|ccc|| |||",
            "refs/tags/v1.0|ddd|eee| |||",
        ]);
        git.answer(
            &["rev-list", "-n", MARKED, "HEAD", "--not", "--remotes"],
            "aaa\naab\n",
        );

        let found = refs(&git, Path::new("/work/tower")).unwrap();

        assert_eq!(found.head.as_deref(), Some("aaa"));
        assert_eq!(found.unpushed, ["aaa", "aab"]);
        let names: Vec<(&str, Option<&str>, &str)> = found
            .refs
            .iter()
            .map(|found| {
                (
                    found.name.as_str(),
                    found.remote.as_deref(),
                    found.commit.as_str(),
                )
            })
            .collect();
        assert_eq!(
            names,
            [
                ("feature/a", None, "aaa"),
                ("old", None, "bbb"),
                ("main", Some("origin"), "ccc"),
                ("v1.0", None, "eee"),
            ]
        );
        let first = &found.refs[0];
        assert!(first.current);
        assert_eq!((first.ahead, first.behind), (2, 1));
        assert_eq!(found.refs[1].upstream, None);
    }

    #[test]
    fn without_a_remote_nothing_counts_as_not_pushed() {
        let git = git(&["refs/heads/main|aaa||*|||"]);

        let found = refs(&git, Path::new("/work/tower")).unwrap();

        assert_eq!(found.unpushed, [] as [String; 0]);
        assert!(git.runs().iter().all(|run| run[0] != "rev-list"));
    }

    #[test]
    fn counts_what_a_pull_brings_in_and_a_push_takes_out() {
        let mut git = FakeGit::new();
        git.answer(&["for-each-ref", "--count=1", "--format=x", REMOTE], "x\n");
        git.answer(&["rev-list", "--count", "HEAD..@{upstream}"], "1\n");
        git.answer(
            &["rev-list", "--count", "HEAD", "--not", "--remotes"],
            "3\n",
        );

        let found = distance(&git, Path::new("/work/tower"));

        assert_eq!((found.to_pull, found.to_push), (1, 3));
    }

    #[test]
    fn without_a_branch_of_a_remote_nothing_is_to_pull_or_push() {
        let mut git = FakeGit::new();
        git.answer(&["for-each-ref", "--count=1", "--format=x", REMOTE], "");

        assert_eq!(
            distance(&git, Path::new("/work/tower")),
            RemoteDistance::default()
        );
        assert!(git.runs().iter().all(|run| run[0] != "rev-list"));
        assert_eq!(
            distance(&FakeGit::new(), Path::new("/work")),
            RemoteDistance::default()
        );
    }

    #[test]
    fn a_folder_without_a_repository_has_none() {
        assert_eq!(refs(&FakeGit::new(), Path::new("/work")), None);
    }
}
