//! Fetch, pull, push and checkout (ADR 0016 and spec 0021, H1 to U5, K1 to K4), each only in
//! a way that can lose nothing: a pull is a fast-forward or nothing, a push never uses force,
//! a checkout does not overwrite, and changes that are not committed are never thrown away.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use serde::Serialize;
use specta::Type;

use crate::git_changes::run;
use crate::git_log::{self, GitLogCommit};
use crate::git_process::{GitChange, GitEnding};
use crate::git_refs::{self, GitRef, GitRefKind, GitRefs};
use crate::git_stash::GitRunner;

/// How long fetch and push may take (R3).
const LIMIT: Duration = Duration::from_secs(120);
/// How long the files of a pull may take to be written. It cannot be stopped in between, so
/// that the folder is never left half done.
const CHECKOUT_LIMIT: Duration = Duration::from_secs(600);
/// So many commits of a push are named; the others are counted.
const NAMED: &str = "200";
/// So much of what Git printed is kept for the details.
const OUTPUT_LIMIT: usize = 20_000;

/// Why a fetch, a pull or a push changed nothing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RemoteProblem {
    /// Something else changes the repository right now, Tower itself or another git.
    Busy,
    /// There is no such branch any more.
    BranchGone,
    /// The branch follows none.
    NoUpstream,
    /// Both have commits the other lacks.
    Diverged {
        upstream: String,
    },
    /// These files have changes the pull would overwrite.
    InTheWay {
        files: Vec<String>,
    },
    /// The branch is checked out in another folder.
    OtherWorktree {
        path: String,
    },
    /// The branch is no longer what the user was shown.
    Changed,
    /// The remote branch has commits that are missing here.
    Behind {
        target: String,
    },
    /// The remote does not take it: a protected branch, a hook, missing rights.
    Refused,
    /// The remote wants to know who is there and Tower cannot answer.
    Authentication,
    Unreachable,
    TimedOut,
    Cancelled,
    Failed,
}

/// A problem with what Git said about it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RemoteError {
    pub problem: RemoteProblem,
    /// What Git printed. Empty if it was not asked at all.
    pub output: String,
}

impl From<RemoteProblem> for RemoteError {
    fn from(problem: RemoteProblem) -> Self {
        Self {
            problem,
            output: String::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Fetched {
    /// How many commits are new here.
    pub commits: u32,
    /// The remotes they came from.
    pub remotes: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Pulled {
    /// How many commits the branch went forward. 0 if there was nothing new.
    pub commits: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CheckedOut {
    /// The local branch that is checked out now.
    pub branch: String,
    /// It was made just now, to follow the remote branch that was chosen.
    pub created: bool,
}

/// What a push would do.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PushPreview {
    pub branch: String,
    /// The commit the branch is at. Only this one is pushed.
    pub commit: String,
    pub remote: String,
    /// The remotes to choose from. Only one if the branch has its place already.
    pub remotes: Vec<String>,
    /// The branch is new on the remote, or is followed from now on.
    pub sets_upstream: bool,
    /// The remote branch has commits that are missing here: the push would be refused.
    pub behind: bool,
    /// What goes out, the newest first.
    pub commits: Vec<GitLogCommit>,
    /// How many that are, also those that are not named.
    pub count: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Pushed {
    /// An address the remote named, for a merge request for instance.
    pub link: Option<String>,
}

/// The changes under way, one per repository at most.
#[derive(Debug, Default)]
pub struct RunningChanges {
    /// The flag that stops each, by the folder Git keeps the repository in.
    stops: Mutex<HashMap<PathBuf, Arc<AtomicBool>>>,
}

/// A change under way. It ends when this goes.
pub struct RunningChange<'a> {
    all: &'a RunningChanges,
    repository: PathBuf,
    stop: Arc<AtomicBool>,
}

impl RunningChanges {
    /// Begins a change.
    ///
    /// # Errors
    ///
    /// Fails if another one is under way in the same repository.
    pub fn begin(
        &self,
        git: &dyn GitRunner,
        folder: &Path,
    ) -> Result<RunningChange<'_>, RemoteError> {
        let repository = repository(git, folder);
        let mut stops = self.stops.lock().unwrap_or_else(PoisonError::into_inner);
        if stops.contains_key(&repository) {
            return Err(RemoteProblem::Busy.into());
        }
        let stop = Arc::new(AtomicBool::new(false));
        stops.insert(repository.clone(), stop.clone());

        Ok(RunningChange {
            all: self,
            repository,
            stop,
        })
    }

    /// Stops what is under way in the repository of this folder, if anything is.
    pub fn stop(&self, git: &dyn GitRunner, folder: &Path) {
        let repository = repository(git, folder);
        let stops = self.stops.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(stop) = stops.get(&repository) {
            stop.store(true, Ordering::Relaxed);
        }
    }
}

impl RunningChange<'_> {
    pub fn stop(&self) -> &AtomicBool {
        &self.stop
    }
}

impl Drop for RunningChange<'_> {
    fn drop(&mut self) {
        self.all
            .stops
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(&self.repository);
    }
}

/// The folder Git keeps the repository in, the same for all its worktrees.
fn repository(git: &dyn GitRunner, folder: &Path) -> PathBuf {
    let place = run(git, folder, &["rev-parse", "--git-common-dir"])
        .map_or_else(|| folder.to_path_buf(), |path| folder.join(path.trim_end()));

    place.canonicalize().unwrap_or(place)
}

/// Fetches all remotes and lets go of remote branches that are gone there (H1).
///
/// # Errors
///
/// Fails if a remote could not be fetched. The others may have been.
pub fn fetch(
    git: &dyn GitRunner,
    folder: &Path,
    stop: &AtomicBool,
) -> Result<Fetched, RemoteError> {
    let before = remote_branches(git, folder);
    change(git, folder, &["fetch", "--all", "--prune"], LIMIT, stop)?;

    let after = remote_branches(git, folder);
    let moved: Vec<&GitRef> = after
        .iter()
        .filter(|branch| {
            !before
                .iter()
                .any(|old| old.id == branch.id && old.commit == branch.commit)
        })
        .collect();
    let known: BTreeSet<&str> = before.iter().map(|branch| branch.commit.as_str()).collect();
    let new_in = |branches: &[&GitRef]| {
        if branches.is_empty() {
            return 0;
        }
        let mut arguments = vec!["rev-list", "--count"];
        arguments.extend(branches.iter().map(|branch| branch.id.as_str()));
        // What a local branch or a tag has is not new here either.
        arguments.extend(["--not", "--branches"]);
        arguments.extend(known.iter().copied());
        number(git, folder, &arguments)
    };

    let mut by_remote: BTreeMap<&str, Vec<&GitRef>> = BTreeMap::new();
    for branch in &moved {
        by_remote
            .entry(branch.remote.as_deref().unwrap_or_default())
            .or_default()
            .push(branch);
    }

    Ok(Fetched {
        commits: new_in(&moved),
        remotes: by_remote
            .into_iter()
            .filter(|(_, branches)| new_in(branches) > 0)
            .map(|(remote, _)| remote.to_string())
            .collect(),
    })
}

/// Fetches the remote of a local branch and moves the branch forward to its upstream, if it
/// has no commits of its own (P1 to P5). Only for the checked out one files change.
///
/// # Errors
///
/// Fails without having changed the branch.
pub fn pull(
    git: &dyn GitRunner,
    folder: &Path,
    branch: &str,
    stop: &AtomicBool,
) -> Result<Pulled, RemoteError> {
    let found = local_branch(git, folder, branch)?;
    let remote = setting(git, folder, &format!("branch.{branch}.remote"))
        .ok_or(RemoteProblem::NoUpstream)?;
    // A branch can follow another local one; then there is nothing to fetch.
    if remote != "." {
        if !remotes(git, folder).contains(&remote) {
            return Err(RemoteProblem::NoUpstream.into());
        }
        change(git, folder, &["fetch", &remote], LIMIT, stop)?;
    }

    // What it follows may have come only now.
    let found = local_branch(git, folder, &found.name)?;
    let upstream = found.upstream.clone().ok_or(RemoteProblem::NoUpstream)?;
    if found.behind == 0 {
        return Ok(Pulled { commits: 0 });
    }
    if found.ahead > 0 {
        return Err(RemoteProblem::Diverged {
            upstream: short(&upstream).to_string(),
        }
        .into());
    }

    if found.current {
        // Never a stash on the user's behalf, and no file Git ignores is overwritten.
        let arguments = [
            "-c",
            "merge.autoStash=false",
            "merge",
            "--ff-only",
            "--no-overwrite-ignore",
            &upstream,
        ];
        // From here on it goes through: a folder half changed helps nobody.
        if stop.load(Ordering::Relaxed) {
            return Err(RemoteProblem::Cancelled.into());
        }
        change(
            git,
            folder,
            &arguments,
            CHECKOUT_LIMIT,
            &AtomicBool::new(false),
        )?;
    } else {
        if let Some(path) = worktree_of(git, folder, &found.id) {
            return Err(RemoteProblem::OtherWorktree { path }.into());
        }
        // Without a `+` Git moves the branch only forward.
        let forward = format!("{upstream}:{}", found.id);
        let arguments = ["fetch", "--no-write-fetch-head", "--no-tags", ".", &forward];
        change(git, folder, &arguments, LIMIT, stop)?;
    }

    Ok(Pulled {
        commits: found.behind,
    })
}

/// Checks out a branch, given by its id (K1 to K4). For a branch of a remote that is the
/// local branch of the same name, made to follow it if there is none yet. Changes that are
/// not committed go along; if one of them, or a file Git ignores, would be overwritten,
/// nothing changes.
///
/// # Errors
///
/// Fails without having changed anything.
pub fn checkout(
    git: &dyn GitRunner,
    folder: &Path,
    id: &str,
    stop: &AtomicBool,
) -> Result<CheckedOut, RemoteError> {
    let all = all_refs(git, folder)?;
    let chosen = all
        .refs
        .iter()
        .find(|found| found.id == id && found.kind != GitRefKind::Tag)
        .ok_or(RemoteProblem::BranchGone)?;
    let local = match chosen.kind {
        GitRefKind::Remote => named(&all, &chosen.name).ok(),
        _ => Some(chosen),
    };

    // Never a branch that is there already, and never a guess of Git's which remote is meant.
    let (branch, created, arguments) = if let Some(local) = local {
        if local.current {
            return Ok(CheckedOut {
                branch: local.name.clone(),
                created: false,
            });
        }
        if let Some(path) = worktree_of(git, folder, &local.id) {
            return Err(RemoteProblem::OtherWorktree { path }.into());
        }
        let arguments = vec![
            "switch".to_string(),
            "--no-guess".to_string(),
            "--no-overwrite-ignore".to_string(),
            local.name.clone(),
        ];
        (local.name.clone(), false, arguments)
    } else {
        let arguments = vec![
            "switch".to_string(),
            "--no-overwrite-ignore".to_string(),
            "--create".to_string(),
            chosen.name.clone(),
            "--track".to_string(),
            chosen.id.clone(),
        ];
        (chosen.name.clone(), true, arguments)
    };

    // From here on it goes through: a folder half changed helps nobody.
    if stop.load(Ordering::Relaxed) {
        return Err(RemoteProblem::Cancelled.into());
    }
    let arguments: Vec<&str> = arguments.iter().map(String::as_str).collect();
    change(
        git,
        folder,
        &arguments,
        CHECKOUT_LIMIT,
        &AtomicBool::new(false),
    )?;

    Ok(CheckedOut { branch, created })
}

/// What a push of the branch would do (U1 and U2). `remote` is the user's choice for a
/// branch that has no place on a remote yet.
///
/// # Errors
///
/// Fails if there is no such branch or no remote.
pub fn push_preview(
    git: &dyn GitRunner,
    folder: &Path,
    branch: &str,
    remote: Option<&str>,
) -> Result<PushPreview, RemoteError> {
    let all = all_refs(git, folder)?;
    let found = named(&all, branch)?;
    let known = remotes(git, folder);
    // An upstream with another name is where the branch was made from, not where it goes.
    let place = all.refs.iter().find(|other| {
        Some(&other.id) == found.upstream.as_ref()
            && other.kind == GitRefKind::Remote
            && other.name == found.name
    });

    let chosen = place
        .and_then(|place| place.remote.clone())
        .or_else(|| remote.map(str::to_string))
        .filter(|remote| known.contains(remote))
        .or_else(|| known.iter().find(|remote| *remote == "origin").cloned())
        .or_else(|| known.first().cloned())
        .ok_or(RemoteProblem::NoUpstream)?;
    let target = all.refs.iter().find(|other| {
        other.kind == GitRefKind::Remote
            && other.remote.as_ref() == Some(&chosen)
            && other.name == found.name
    });

    let there = target.map_or_else(
        || format!("--remotes={}", literal(&chosen)),
        |target| target.id.clone(),
    );
    let out = [found.id.as_str(), "--not", there.as_str()];
    let behind = target.is_some_and(|target| {
        number(
            git,
            folder,
            &["rev-list", "--count", &target.id, "--not", &found.id],
        ) > 0
    });

    Ok(PushPreview {
        branch: found.name.clone(),
        commit: found.commit.clone(),
        remotes: if place.is_some() {
            vec![chosen.clone()]
        } else {
            known
        },
        remote: chosen,
        sets_upstream: place.is_none(),
        behind,
        commits: git_log::of(git, folder, NAMED, &out).unwrap_or_default(),
        count: number(git, folder, &[&["rev-list", "--count"], &out[..]].concat()),
    })
}

/// Pushes the branch as it was shown: `commit` is where it stood (U3 to U5).
///
/// # Errors
///
/// Fails without having changed the remote.
pub fn push(
    git: &dyn GitRunner,
    folder: &Path,
    branch: &str,
    remote: &str,
    commit: &str,
    stop: &AtomicBool,
) -> Result<Pushed, RemoteError> {
    let preview = push_preview(git, folder, branch, Some(remote))?;
    if preview.commit != commit || preview.remote != remote {
        return Err(RemoteProblem::Changed.into());
    }

    let way = format!("refs/heads/{branch}:refs/heads/{branch}");
    let mut arguments = vec!["push", "--porcelain", "--no-follow-tags"];
    if preview.sets_upstream {
        arguments.push("--set-upstream");
    }
    arguments.extend([remote, &way]);
    let done = change(git, folder, &arguments, LIMIT, stop).map_err(|mut error| {
        if let RemoteProblem::Behind { target } = &mut error.problem {
            *target = format!("{remote}/{branch}");
        }
        error
    })?;

    Ok(Pushed {
        link: link(&done.stderr),
    })
}

/// The names of the remotes.
pub(crate) fn remotes(git: &dyn GitRunner, folder: &Path) -> Vec<String> {
    run(git, folder, &["remote"])
        .map_or_default(|names| names.lines().map(str::to_string).collect())
}

/// Runs a git that changes something. What it says about a failure becomes the problem.
fn change(
    git: &dyn GitRunner,
    folder: &Path,
    arguments: &[&str],
    limit: Duration,
    stop: &AtomicBool,
) -> Result<GitChange, RemoteError> {
    let done = git
        .change(folder, arguments, limit, stop)
        .map_err(|error| RemoteError {
            problem: RemoteProblem::Failed,
            output: error.to_string(),
        })?;
    let problem = match done.ending {
        GitEnding::Succeeded => return Ok(done),
        GitEnding::TimedOut => RemoteProblem::TimedOut,
        GitEnding::Stopped => RemoteProblem::Cancelled,
        GitEnding::Failed => problem(&done),
    };
    let said = format!("{}\n{}", done.stderr.trim_end(), done.stdout.trim_end());

    Err(RemoteError {
        problem,
        output: without_secrets(said.trim())
            .chars()
            .take(OUTPUT_LIMIT)
            .collect(),
    })
}

/// The text with addresses that name no user and no password: an address of a remote can hold
/// a token, and what Git says is shown.
fn without_secrets(text: &str) -> String {
    let mut clean = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find("://") {
        let (before, after) = rest.split_at(at + 3);
        clean.push_str(before);
        let host = after
            .find(|character: char| character.is_whitespace() || "/'\"".contains(character))
            .unwrap_or(after.len());
        let user = after[..host].rfind('@').map_or(0, |sign| sign + 1);
        rest = &after[user..];
    }
    clean.push_str(rest);

    clean
}

/// What Git means by its messages.
fn problem(done: &GitChange) -> RemoteProblem {
    let says = |texts: &[&str]| {
        texts
            .iter()
            .any(|text| done.stderr.contains(text) || done.stdout.contains(text))
    };

    if says(&[
        "would be overwritten by merge",
        "would be overwritten by checkout",
    ]) {
        let files = done
            .stderr
            .lines()
            .filter_map(|line| line.strip_prefix('\t'))
            .map(str::to_string)
            .collect();
        return RemoteProblem::InTheWay { files };
    }
    if says(&["[remote rejected]", "pre-receive hook declined"]) {
        return RemoteProblem::Refused;
    }
    if says(&["(fetch first)", "(non-fast-forward)", "(stale info)"]) {
        return RemoteProblem::Behind {
            target: String::new(),
        };
    }
    if says(&[
        ".lock': File exists",
        "Another git process seems to be running",
    ]) {
        return RemoteProblem::Busy;
    }
    if says(&[
        "Permission denied (",
        "could not read Username",
        "could not read Password",
        "Authentication failed",
        "Host key verification failed",
        "HTTP Basic: Access denied",
        "returned error: 401",
        "returned error: 403",
    ]) {
        return RemoteProblem::Authentication;
    }
    if says(&[
        "Could not resolve host",
        "Connection refused",
        "Connection timed out",
        "Network is unreachable",
        "No route to host",
        "Failed to connect to",
        "Temporary failure in name resolution",
    ]) {
        return RemoteProblem::Unreachable;
    }

    RemoteProblem::Failed
}

/// The address the remote named after a push. One to propose the changes at goes before any
/// other.
fn link(stderr: &str) -> Option<String> {
    let links: Vec<&str> = stderr
        .lines()
        .filter_map(|line| line.strip_prefix("remote:"))
        .flat_map(str::split_whitespace)
        .filter(|word| word.starts_with("https://") || word.starts_with("http://"))
        .collect();

    links
        .iter()
        .find(|link| {
            ["merge_requests", "/pull/", "pull-requests", "/compare/"]
                .iter()
                .any(|part| link.contains(part))
        })
        .or(links.first())
        .map(ToString::to_string)
}

fn all_refs(git: &dyn GitRunner, folder: &Path) -> Result<GitRefs, RemoteError> {
    git_refs::refs(git, folder).ok_or_else(|| RemoteProblem::Failed.into())
}

fn named<'a>(all: &'a GitRefs, branch: &str) -> Result<&'a GitRef, RemoteError> {
    all.refs
        .iter()
        .find(|found| found.kind == GitRefKind::Local && found.name == branch)
        .ok_or_else(|| RemoteProblem::BranchGone.into())
}

fn local_branch(git: &dyn GitRunner, folder: &Path, name: &str) -> Result<GitRef, RemoteError> {
    named(&all_refs(git, folder)?, name).cloned()
}

fn remote_branches(git: &dyn GitRunner, folder: &Path) -> Vec<GitRef> {
    git_refs::refs(git, folder).map_or_default(|all| {
        all.refs
            .into_iter()
            .filter(|found| found.kind == GitRefKind::Remote)
            .collect()
    })
}

fn setting(git: &dyn GitRunner, folder: &Path, name: &str) -> Option<String> {
    run(git, folder, &["config", "--get", name]).map(|value| value.trim_end().to_string())
}

fn number(git: &dyn GitRunner, folder: &Path, arguments: &[&str]) -> u32 {
    run(git, folder, arguments)
        .and_then(|text| text.trim().parse().ok())
        .unwrap_or_default()
}

/// The other folder a branch is checked out in.
fn worktree_of(git: &dyn GitRunner, folder: &Path, id: &str) -> Option<String> {
    let path = run(
        git,
        folder,
        &["for-each-ref", "--format=%(worktreepath)", id],
    )?;
    let path = path.trim_end_matches('\n');

    (!path.is_empty()).then(|| path.to_string())
}

/// The name of a branch without what Git puts before it.
fn short(id: &str) -> &str {
    ["refs/remotes/", "refs/heads/"]
        .iter()
        .find_map(|start| id.strip_prefix(start))
        .unwrap_or(id)
}

/// A name as a pattern that matches only itself.
fn literal(name: &str) -> String {
    name.chars()
        .flat_map(|character| {
            let special = matches!(character, '*' | '?' | '[' | '\\');
            special.then_some('\\').into_iter().chain([character])
        })
        .collect()
}

#[cfg(test)]
mod tests {
    //! Against a real `git` with a remote in a folder: what matters is what Git really does.

    use std::process::Command;

    use super::*;
    use crate::git_stash::LocalGit;

    /// A remote, the user's clone `mine` and the clone `theirs` of someone else.
    struct Place(PathBuf);

    impl Drop for Place {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    impl Place {
        fn new(name: &str) -> Self {
            let folder =
                std::env::temp_dir().join(format!("tower-remote-{name}-{}", std::process::id()));
            std::fs::create_dir_all(folder.join("theirs")).unwrap();
            let place = Self(folder);
            place.git("", &["init", "-q", "--bare", "-b", "main", "origin.git"]);
            place.git("theirs", &["init", "-q", "-b", "main"]);
            place.git("theirs", &["remote", "add", "origin", "../origin.git"]);
            place.commit("theirs", "a.txt", "eins\n");
            place.git("theirs", &["branch", "side"]);
            place.git("theirs", &["push", "-q", "-u", "origin", "main", "side"]);
            place.git("", &["clone", "-q", "origin.git", "mine"]);
            place.git("mine", &["branch", "-q", "--track", "side", "origin/side"]);
            place
        }

        fn git(&self, clone: &str, arguments: &[&str]) -> String {
            let done = Command::new("git")
                .current_dir(self.0.join(clone))
                .args(["-c", "user.name=Ada", "-c", "user.email=ada@x.org"])
                .args(arguments)
                .env("GIT_CONFIG_GLOBAL", "/dev/null")
                .output()
                .unwrap();
            assert!(done.status.success(), "{arguments:?}: {done:?}");
            String::from_utf8(done.stdout).unwrap().trim().to_string()
        }

        fn commit(&self, clone: &str, file: &str, text: &str) {
            std::fs::write(self.0.join(clone).join(file), text).unwrap();
            self.git(clone, &["add", "-A"]);
            self.git(clone, &["commit", "-q", "-m", file]);
        }

        /// Someone else pushes a commit to a branch.
        fn theirs(&self, branch: &str, file: &str, text: &str) {
            self.git("theirs", &["checkout", "-q", branch]);
            self.commit("theirs", file, text);
            self.git("theirs", &["push", "-q"]);
        }

        fn mine(&self) -> PathBuf {
            self.0.join("mine")
        }

        fn at(&self, clone: &str, name: &str) -> String {
            self.git(clone, &["rev-parse", name])
        }

        fn pull(&self, branch: &str) -> Result<Pulled, RemoteProblem> {
            pull(&LocalGit, &self.mine(), branch, &AtomicBool::new(false))
                .map_err(|error| error.problem)
        }

        fn checkout(&self, id: &str) -> Result<CheckedOut, RemoteProblem> {
            checkout(&LocalGit, &self.mine(), id, &AtomicBool::new(false))
                .map_err(|error| error.problem)
        }

        fn current(&self) -> String {
            self.git("mine", &["branch", "--show-current"])
        }

        fn preview(&self, branch: &str) -> PushPreview {
            push_preview(&LocalGit, &self.mine(), branch, None).unwrap()
        }

        fn push(&self, preview: &PushPreview) -> Result<Pushed, RemoteProblem> {
            push(
                &LocalGit,
                &self.mine(),
                &preview.branch,
                &preview.remote,
                &preview.commit,
                &AtomicBool::new(false),
            )
            .map_err(|error| error.problem)
        }
    }

    #[test]
    fn a_fetch_counts_what_is_new_and_forgets_what_is_gone() {
        let place = Place::new("fetch");
        let fetch = || fetch(&LocalGit, &place.mine(), &AtomicBool::new(false)).unwrap();
        let nothing = Fetched {
            commits: 0,
            remotes: Vec::new(),
        };
        assert_eq!(fetch(), nothing);

        place.theirs("main", "b.txt", "b\n");
        place.theirs("main", "c.txt", "c\n");
        place.git("theirs", &["push", "-q", "origin", "main:copy", ":side"]);

        assert_eq!(
            fetch(),
            Fetched {
                commits: 2,
                remotes: vec!["origin".to_string()]
            }
        );
        let branches = place.git("mine", &["branch", "-r", "--format=%(refname:short)"]);
        assert!(!branches.contains("origin/side"), "{branches}");
        assert_eq!(fetch(), nothing);
    }

    #[test]
    fn a_pull_moves_the_checked_out_branch_and_its_files() {
        let place = Place::new("pull");
        place.theirs("main", "b.txt", "b\n");
        std::fs::write(place.mine().join("a.txt"), "meins\n").unwrap();

        // A change to another file is not in the way and stays.
        assert_eq!(place.pull("main"), Ok(Pulled { commits: 1 }));

        assert_eq!(place.at("mine", "main"), place.at("theirs", "main"));
        assert!(place.mine().join("b.txt").exists());
        let kept = std::fs::read_to_string(place.mine().join("a.txt")).unwrap();
        assert_eq!(kept, "meins\n");
        assert_eq!(place.pull("main"), Ok(Pulled { commits: 0 }));
    }

    #[test]
    fn a_pull_moves_another_branch_without_checking_it_out() {
        let place = Place::new("other");
        place.theirs("side", "b.txt", "b\n");

        assert_eq!(place.pull("side"), Ok(Pulled { commits: 1 }));

        assert_eq!(place.at("mine", "side"), place.at("theirs", "side"));
        assert!(!place.mine().join("b.txt").exists());
        assert_eq!(place.git("mine", &["branch", "--show-current"]), "main");
    }

    #[test]
    fn a_pull_changes_nothing_if_both_sides_went_on() {
        let place = Place::new("diverged");
        place.theirs("main", "b.txt", "b\n");
        place.theirs("side", "b.txt", "b\n");
        place.commit("mine", "c.txt", "c\n");
        let before = place.at("mine", "main");

        let diverged = Err(RemoteProblem::Diverged {
            upstream: "origin/main".to_string(),
        });
        assert_eq!(place.pull("main"), diverged);
        assert_eq!(place.at("mine", "main"), before);
    }

    #[test]
    fn a_pull_never_overwrites_a_change_or_a_file_of_the_user() {
        let place = Place::new("way");
        place.theirs("main", "a.txt", "ihres\n");
        place.theirs("main", "b.txt", "ihres\n");
        let before = place.at("mine", "main");
        let in_the_way = |file: &str| {
            Err(RemoteProblem::InTheWay {
                files: vec![file.to_string()],
            })
        };

        // Even if the user lets Git stash by itself.
        place.git("mine", &["config", "merge.autoStash", "true"]);
        std::fs::write(place.mine().join("a.txt"), "meins\n").unwrap();
        assert_eq!(place.pull("main"), in_the_way("a.txt"));

        place.git("mine", &["checkout", "-q", "a.txt"]);
        std::fs::write(place.mine().join("b.txt"), "meins\n").unwrap();
        assert_eq!(place.pull("main"), in_the_way("b.txt"));

        // Neither one that Git ignores.
        std::fs::write(place.mine().join(".git/info/exclude"), "b.txt\n").unwrap();
        assert_eq!(place.pull("main"), in_the_way("b.txt"));

        assert_eq!(place.at("mine", "main"), before);
        let kept = std::fs::read_to_string(place.mine().join("b.txt")).unwrap();
        assert_eq!(kept, "meins\n");
    }

    #[test]
    fn a_pull_says_what_stands_against_it() {
        let place = Place::new("against");
        assert_eq!(place.pull("weg"), Err(RemoteProblem::BranchGone));
        place.git("mine", &["branch", "-q", "--no-track", "allein"]);
        assert_eq!(place.pull("allein"), Err(RemoteProblem::NoUpstream));

        place.theirs("side", "b.txt", "b\n");
        place.git("mine", &["worktree", "add", "-q", "../elsewhere", "side"]);
        let Err(RemoteProblem::OtherWorktree { path }) = place.pull("side") else {
            panic!("the branch is checked out elsewhere");
        };
        assert!(path.ends_with("elsewhere"));

        std::fs::rename(place.0.join("origin.git"), place.0.join("gone.git")).unwrap();
        assert_eq!(place.pull("main"), Err(RemoteProblem::Failed));
    }

    #[test]
    fn a_checkout_takes_the_changes_along_that_are_not_in_the_way() {
        let place = Place::new("checkout");
        place.git("mine", &["checkout", "-q", "side"]);
        place.commit("mine", "b.txt", "b\n");
        place.git("mine", &["checkout", "-q", "main"]);
        std::fs::write(place.mine().join("a.txt"), "meins\n").unwrap();
        std::fs::write(place.mine().join("neu.txt"), "neu\n").unwrap();

        let side = CheckedOut {
            branch: "side".to_string(),
            created: false,
        };
        assert_eq!(place.checkout("refs/heads/side"), Ok(side.clone()));

        assert_eq!(place.current(), "side");
        assert!(place.mine().join("b.txt").exists());
        let kept = std::fs::read_to_string(place.mine().join("a.txt")).unwrap();
        assert_eq!(kept, "meins\n");
        assert!(place.mine().join("neu.txt").exists());
        // Once more changes nothing.
        assert_eq!(place.checkout("refs/heads/side"), Ok(side));
    }

    #[test]
    fn a_checkout_never_overwrites_a_change_or_a_file_of_the_user() {
        let place = Place::new("checkout-way");
        place.git("mine", &["checkout", "-q", "side"]);
        place.commit("mine", "a.txt", "anders\n");
        place.commit("mine", "b.txt", "b\n");
        place.git("mine", &["checkout", "-q", "main"]);
        let in_the_way = |file: &str| {
            Err(RemoteProblem::InTheWay {
                files: vec![file.to_string()],
            })
        };

        std::fs::write(place.mine().join("a.txt"), "meins\n").unwrap();
        assert_eq!(place.checkout("refs/heads/side"), in_the_way("a.txt"));

        place.git("mine", &["checkout", "-q", "a.txt"]);
        std::fs::write(place.mine().join("b.txt"), "meins\n").unwrap();
        assert_eq!(place.checkout("refs/heads/side"), in_the_way("b.txt"));

        // Neither one that Git ignores.
        std::fs::write(place.mine().join(".git/info/exclude"), "b.txt\n").unwrap();
        assert_eq!(place.checkout("refs/heads/side"), in_the_way("b.txt"));

        assert_eq!(place.current(), "main");
        let kept = std::fs::read_to_string(place.mine().join("b.txt")).unwrap();
        assert_eq!(kept, "meins\n");
    }

    #[test]
    fn a_branch_of_the_remote_is_checked_out_as_a_local_one_that_follows_it() {
        let place = Place::new("checkout-remote");
        place.git("theirs", &["push", "-q", "origin", "main:feature/x"]);
        place.git("mine", &["fetch", "-q"]);

        assert_eq!(
            place.checkout("refs/remotes/origin/feature/x"),
            Ok(CheckedOut {
                branch: "feature/x".to_string(),
                created: true,
            })
        );
        assert_eq!(place.current(), "feature/x");
        assert_eq!(
            place.git(
                "mine",
                &["rev-parse", "--abbrev-ref", "feature/x@{upstream}"]
            ),
            "origin/feature/x"
        );

        // A local branch of that name is taken as it is.
        place.theirs("side", "b.txt", "b\n");
        place.git("mine", &["fetch", "-q"]);
        let before = place.at("mine", "side");
        assert_eq!(
            place.checkout("refs/remotes/origin/side"),
            Ok(CheckedOut {
                branch: "side".to_string(),
                created: false,
            })
        );
        assert_eq!(place.current(), "side");
        assert_eq!(place.at("mine", "side"), before);
    }

    #[test]
    fn a_checkout_says_what_stands_against_it() {
        let place = Place::new("checkout-against");
        assert_eq!(
            place.checkout("refs/heads/weg"),
            Err(RemoteProblem::BranchGone)
        );
        place.git("mine", &["worktree", "add", "-q", "../elsewhere", "side"]);
        let Err(RemoteProblem::OtherWorktree { path }) = place.checkout("refs/heads/side") else {
            panic!("the branch is checked out elsewhere");
        };
        assert!(path.ends_with("elsewhere"));
        assert_eq!(place.current(), "main");
    }

    #[test]
    fn a_push_sends_what_was_shown() {
        let place = Place::new("push");
        place.commit("mine", "b.txt", "b\n");
        let preview = place.preview("main");
        assert_eq!(preview.count, 1);
        assert_eq!(preview.commits[0].subject, "b.txt");
        assert_eq!(preview.remotes, ["origin"]);
        assert!(!preview.sets_upstream && !preview.behind);

        // A commit that came after the user looked does not go out with it.
        place.commit("mine", "c.txt", "c\n");
        assert_eq!(place.push(&preview), Err(RemoteProblem::Changed));

        assert_eq!(
            place.push(&place.preview("main")),
            Ok(Pushed { link: None })
        );
        assert_eq!(place.at("origin.git", "main"), place.at("mine", "main"));
        assert_eq!(place.preview("main").count, 0);
    }

    #[test]
    fn a_new_branch_goes_out_under_its_name_whatever_it_was_made_from() {
        let place = Place::new("new");
        place.git(
            "mine",
            &[
                "checkout",
                "-q",
                "-b",
                "feature/x",
                "--track",
                "origin/main",
            ],
        );
        place.commit("mine", "b.txt", "b\n");
        let before = place.at("origin.git", "main");

        let preview = place.preview("feature/x");
        assert!(preview.sets_upstream);
        assert_eq!(preview.count, 1);
        place.push(&preview).unwrap();

        assert_eq!(place.at("origin.git", "main"), before);
        assert_eq!(
            place.at("origin.git", "feature/x"),
            place.at("mine", "feature/x")
        );
        assert_eq!(
            place.at("mine", "feature/x@{upstream}"),
            place.at("mine", "feature/x")
        );
    }

    #[test]
    fn a_push_is_refused_if_the_remote_went_on() {
        let place = Place::new("refused");
        place.theirs("main", "b.txt", "b\n");
        place.commit("mine", "c.txt", "c\n");
        let preview = place.preview("main");
        // Nothing was fetched, so it is not known yet.
        assert!(!preview.behind);

        assert_eq!(
            place.push(&preview),
            Err(RemoteProblem::Behind {
                target: "origin/main".to_string()
            })
        );

        place.git("mine", &["fetch", "-q"]);
        assert!(place.preview("main").behind);
    }

    #[test]
    fn a_hook_of_the_remote_can_refuse_a_push_and_its_link_is_found() {
        use std::os::unix::fs::PermissionsExt;

        let place = Place::new("hook");
        let hook = |text: &str| {
            let path = place.0.join("origin.git/hooks/pre-receive");
            std::fs::write(&path, format!("#!/bin/sh\n{text}\n")).unwrap();
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        };
        place.commit("mine", "b.txt", "b\n");

        hook("echo geschützt; exit 1");
        let preview = place.preview("main");
        let refused = push(
            &LocalGit,
            &place.mine(),
            "main",
            "origin",
            &preview.commit,
            &AtomicBool::new(false),
        )
        .unwrap_err();
        assert_eq!(refused.problem, RemoteProblem::Refused);
        assert!(refused.output.contains("geschützt"), "{}", refused.output);

        hook("echo 'Neu: https://x.org/p/-/merge_requests/new?b=main'");
        assert_eq!(
            place.push(&preview).unwrap().link.as_deref(),
            Some("https://x.org/p/-/merge_requests/new?b=main")
        );
    }

    #[test]
    fn one_change_at_a_time_per_repository() {
        let place = Place::new("one");
        place.git("mine", &["worktree", "add", "-q", "../elsewhere", "side"]);
        let changes = RunningChanges::default();

        let first = changes.begin(&LocalGit, &place.mine()).ok().unwrap();
        let elsewhere = place.0.join("elsewhere");
        assert!(changes.begin(&LocalGit, &elsewhere).is_err());
        assert!(changes.begin(&LocalGit, &place.0.join("theirs")).is_ok());

        changes.stop(&LocalGit, &elsewhere);
        assert!(first.stop().load(Ordering::Relaxed));
        drop(first);
        assert!(changes.begin(&LocalGit, &elsewhere).is_ok());
    }

    #[test]
    fn a_lock_of_another_git_and_a_stop_are_told_apart() {
        let place = Place::new("lock");
        place.theirs("main", "b.txt", "b\n");
        let lock = place.mine().join(".git/index.lock");
        std::fs::write(&lock, "").unwrap();
        assert_eq!(place.pull("main"), Err(RemoteProblem::Busy));
        std::fs::remove_file(&lock).unwrap();

        let stopped = fetch(&LocalGit, &place.mine(), &AtomicBool::new(true)).unwrap_err();
        assert_eq!(stopped.problem, RemoteProblem::Cancelled);
    }

    #[test]
    fn what_git_says_is_shown_without_passwords() {
        assert_eq!(
            without_secrets(
                "fatal: 'https://token@x.org/a.git' und http://ada:geheim@y.org\nssh://git@z.org/b mail@x.org"
            ),
            "fatal: 'https://x.org/a.git' und http://y.org\nssh://z.org/b mail@x.org"
        );
    }

    #[test]
    fn what_git_says_about_the_remote_is_understood() {
        let said = |stderr: &str| {
            problem(&GitChange {
                ending: GitEnding::Failed,
                stdout: String::new(),
                stderr: stderr.to_string(),
            })
        };

        for text in [
            "git@x.org: Permission denied (publickey).",
            "fatal: could not read Username for 'https://x.org': terminal prompts disabled",
            "fatal: unable to access 'https://x.org/': The requested URL returned error: 403",
        ] {
            assert_eq!(said(text), RemoteProblem::Authentication, "{text}");
        }
        assert_eq!(
            said("ssh: Could not resolve hostname x.org: Name or service not known"),
            RemoteProblem::Unreachable
        );
        assert_eq!(
            said("fatal: unable to access 'https://x.org/': Could not resolve host: x.org"),
            RemoteProblem::Unreachable
        );
    }
}
