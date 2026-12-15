//! Where the branch of a folder began: which branch it was made from and the last commit the
//! two have in common (spec 0019, D12).
//!
//! Git does not keep which branch another one was made from. Its reflog usually tells; where
//! it does not, e.g. for a branch that came from the server, the main branch stands in.

use std::path::Path;

use crate::git_changes::run;
use crate::git_stash::GitRunner;

/// The start of a branch.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BranchStart {
    /// The branch it was made from, as it is shown, e.g. `main`.
    pub name: String,
    /// The last commit both have.
    pub commit: String,
}

/// The names a main branch usually has.
const MAIN_BRANCHES: [&str; 2] = ["main", "master"];
const REMOTE: &str = "origin/";

/// The start of the branch that is checked out. `None` on the main branch itself, without a
/// branch, and if nothing tells where it began.
pub fn branch_start(git: &dyn GitRunner, folder: &Path) -> Option<BranchStart> {
    let current = line(git, folder, &["symbolic-ref", "--short", "-q", "HEAD"])?;
    let main = line(git, folder, &["rev-parse", "--abbrev-ref", "origin/HEAD"])
        .and_then(|name| name.strip_prefix(REMOTE).map(str::to_string));
    let is_main = match &main {
        Some(main) => *main == current,
        None => MAIN_BRANCHES.contains(&current.as_str()),
    };
    if is_main {
        return None;
    }

    made_from(git, folder, &current)
        .into_iter()
        .chain(main)
        .chain(MAIN_BRANCHES.map(str::to_string))
        .filter(|name| *name != current)
        .find_map(|name| {
            let commit = common_commit(git, folder, &name)?;
            Some(BranchStart { name, commit })
        })
}

/// The branch the reflog names as the origin of this one, without `origin/`.
fn made_from(git: &dyn GitRunner, folder: &Path, branch: &str) -> Option<String> {
    let own = format!("refs/heads/{branch}");
    let log = run(git, folder, &["reflog", "show", "--format=%gs", &own, "--"])?;
    let origin = log.lines().last()?.strip_prefix("branch: Created from ")?;

    let name = if origin == "HEAD" {
        // Made from what was checked out: the first change to the branch says what that was.
        let moves = run(
            git,
            folder,
            &["reflog", "show", "--format=%gs", "HEAD", "--"],
        )?;
        let arrived = format!(" to {branch}");
        moves
            .lines()
            .rev()
            .find_map(|line| {
                line.strip_prefix("checkout: moving from ")?
                    .strip_suffix(&arrived)
            })?
            .to_string()
    } else {
        origin.to_string()
    };

    let name = name.strip_prefix("refs/heads/").unwrap_or(&name);
    let name = name.strip_prefix("refs/remotes/").unwrap_or(name);
    Some(name.strip_prefix(REMOTE).unwrap_or(name).to_string())
}

/// The last commit `HEAD` has in common with the branch, here or on the server: the later of
/// the two, as either may lag behind.
fn common_commit(git: &dyn GitRunner, folder: &Path, branch: &str) -> Option<String> {
    let here = line(
        git,
        folder,
        &["merge-base", "HEAD", &format!("refs/heads/{branch}")],
    );
    let there = line(
        git,
        folder,
        &[
            "merge-base",
            "HEAD",
            &format!("refs/remotes/{REMOTE}{branch}"),
        ],
    );

    match (here, there) {
        (Some(here), Some(there)) if here != there => {
            let earlier = line(git, folder, &["merge-base", &here, &there]);
            Some(if earlier.as_ref() == Some(&here) {
                there
            } else {
                here
            })
        }
        (here, there) => here.or(there),
    }
}

fn line(git: &dyn GitRunner, folder: &Path, arguments: &[&str]) -> Option<String> {
    let text = run(git, folder, arguments)?;
    let text = text.trim();

    (!text.is_empty()).then(|| text.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git_stash::FakeGit;

    const FOLDER: &str = "/work/tower";

    fn on_branch(branch: &str) -> FakeGit {
        let mut git = FakeGit::new();
        git.answer(
            &["symbolic-ref", "--short", "-q", "HEAD"],
            &format!("{branch}\n"),
        );
        git
    }

    fn reflog(git: &mut FakeGit, of: &str, lines: &str) {
        git.answer(&["reflog", "show", "--format=%gs", of, "--"], lines);
    }

    fn start(git: &FakeGit) -> Option<(String, String)> {
        branch_start(git, Path::new(FOLDER)).map(|start| (start.name, start.commit))
    }

    fn found(name: &str, commit: &str) -> (String, String) {
        (name.to_string(), commit.to_string())
    }

    #[test]
    fn the_reflog_names_the_branch_it_was_made_from() {
        let mut git = on_branch("feature");
        reflog(
            &mut git,
            "refs/heads/feature",
            "commit: more\nbranch: Created from develop\n",
        );
        git.answer(&["merge-base", "HEAD", "refs/heads/develop"], "abc\n");

        assert_eq!(start(&git), Some(found("develop", "abc")));
    }

    #[test]
    fn a_branch_made_from_what_was_checked_out_began_at_the_branch_before() {
        let mut git = on_branch("feature");
        reflog(
            &mut git,
            "refs/heads/feature",
            "branch: Created from HEAD\n",
        );
        reflog(
            &mut git,
            "HEAD",
            "checkout: moving from other to feature\ncheckout: moving from feature to other\n\
             checkout: moving from epic to feature\n",
        );
        git.answer(&["merge-base", "HEAD", "refs/heads/epic"], "abc\n");

        assert_eq!(start(&git), Some(found("epic", "abc")));
    }

    #[test]
    fn a_branch_from_the_server_is_compared_with_the_main_branch() {
        let mut git = on_branch("feature");
        reflog(
            &mut git,
            "refs/heads/feature",
            "branch: Created from refs/remotes/origin/feature\n",
        );
        git.answer(
            &["rev-parse", "--abbrev-ref", "origin/HEAD"],
            "origin/trunk\n",
        );
        git.answer(
            &["merge-base", "HEAD", "refs/remotes/origin/trunk"],
            "abc\n",
        );

        assert_eq!(start(&git), Some(found("trunk", "abc")));
    }

    #[test]
    fn the_later_of_the_two_commits_counts() {
        let mut git = on_branch("feature");
        git.answer(&["merge-base", "HEAD", "refs/heads/main"], "old\n");
        git.answer(&["merge-base", "HEAD", "refs/remotes/origin/main"], "new\n");
        git.answer(&["merge-base", "old", "new"], "old\n");

        assert_eq!(start(&git), Some(found("main", "new")));
    }

    #[test]
    fn the_main_branch_and_a_lone_commit_have_no_start() {
        let mut git = on_branch("main");
        git.answer(&["merge-base", "HEAD", "refs/heads/master"], "abc\n");

        assert_eq!(start(&git), None);
        assert_eq!(start(&FakeGit::new()), None);
    }
}
