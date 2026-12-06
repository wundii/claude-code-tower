//! Which branch a folder's Git repository is on. Read straight from the repository's files, so
//! no `git` has to be started for it.

use std::path::{Path, PathBuf};

use crate::file_system::FileSystem;

const BRANCH_PREFIX: &str = "ref: refs/heads/";
const WORKTREE_PREFIX: &str = "gitdir:";
const STASH_LOG: &str = "logs/refs/stash";
/// How much of a commit's id is shown when no branch is checked out.
const SHORT_COMMIT_LENGTH: usize = 7;

/// The branch that is checked out in the folder, or the start of the commit's id if none is.
/// `None` if the folder is not the top of a Git repository or a worktree.
pub fn current_branch(file_system: &dyn FileSystem, folder: &Path) -> Option<String> {
    let head = read(file_system, &git_folder(file_system, folder)?.join("HEAD"))?;
    let head = head.trim();

    match head.strip_prefix(BRANCH_PREFIX) {
        Some(branch) => Some(branch.to_string()),
        None => head.get(..SHORT_COMMIT_LENGTH).map(str::to_string),
    }
}

/// How many stashes the folder's repository has. Git keeps one line per stash in a log.
pub fn stash_count(file_system: &dyn FileSystem, folder: &Path) -> u32 {
    let Some(git) = git_folder(file_system, folder) else {
        return 0;
    };
    // The stashes of a worktree are those of its repository, which `commondir` points to.
    let shared = read(file_system, &git.join("commondir"))
        .map_or_else(|| git.clone(), |common| git.join(common.trim()));
    let log = read(file_system, &shared.join(STASH_LOG)).unwrap_or_default();
    let stashes = log.lines().filter(|line| !line.trim().is_empty()).count();

    u32::try_from(stashes).unwrap_or(u32::MAX)
}

/// Where the data of the folder's checkout lies: `.git` itself, or for a worktree the folder
/// the file `.git` points to. `None` if the folder is not the top of a repository.
fn git_folder(file_system: &dyn FileSystem, folder: &Path) -> Option<PathBuf> {
    let git = folder.join(".git");
    if read(file_system, &git.join("HEAD")).is_some() {
        return Some(git);
    }

    let pointer = read(file_system, &git)?;
    let data = pointer.trim().strip_prefix(WORKTREE_PREFIX)?.trim();

    Some(folder.join(PathBuf::from(data)))
}

/// A file's text. A file that is missing or cannot be read is no reason to fail: the folder
/// then simply shows no branch.
fn read(file_system: &dyn FileSystem, path: &Path) -> Option<String> {
    file_system.read_text(path).ok().flatten()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    fn branch(files: &MemoryFileSystem) -> Option<String> {
        current_branch(files, Path::new("/work/tower"))
    }

    #[test]
    fn reads_the_branch_that_is_checked_out() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/tower/.git/HEAD", "ref: refs/heads/main\n");

        assert_eq!(branch(&files).as_deref(), Some("main"));
    }

    #[test]
    fn keeps_the_slashes_in_the_name_of_a_branch() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/tower/.git/HEAD", "ref: refs/heads/feature/usage\n");

        assert_eq!(branch(&files).as_deref(), Some("feature/usage"));
    }

    #[test]
    fn shows_the_start_of_the_commit_if_no_branch_is_checked_out() {
        let files = MemoryFileSystem::new();
        files.add_file(
            "/work/tower/.git/HEAD",
            "4f9d2c81aa07b6f3e5d1c0b9a8f7e6d5c4b3a291\n",
        );

        assert_eq!(branch(&files).as_deref(), Some("4f9d2c8"));
    }

    #[test]
    fn follows_a_worktree_to_the_data_of_its_repository() {
        let files = MemoryFileSystem::new();
        files.add_file(
            "/work/tower/.git",
            "gitdir: /work/main/.git/worktrees/tower\n",
        );
        files.add_file(
            "/work/main/.git/worktrees/tower/HEAD",
            "ref: refs/heads/fix\n",
        );

        assert_eq!(branch(&files).as_deref(), Some("fix"));
    }

    #[test]
    fn has_no_branch_for_a_folder_without_git() {
        let files = MemoryFileSystem::new();
        files.add_folder("/work/tower");

        assert_eq!(branch(&files), None);
    }

    #[test]
    fn counts_the_stashes_of_a_repository() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/tower/.git/HEAD", "ref: refs/heads/main\n");
        files.add_file("/work/tower/.git/logs/refs/stash", "a\nb\nc\n");

        assert_eq!(stash_count(&files, Path::new("/work/tower")), 3);
    }

    #[test]
    fn a_repository_without_stashes_and_a_plain_folder_have_none() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/tower/.git/HEAD", "ref: refs/heads/main\n");
        files.add_folder("/work/plain");

        assert_eq!(stash_count(&files, Path::new("/work/tower")), 0);
        assert_eq!(stash_count(&files, Path::new("/work/plain")), 0);
    }

    #[test]
    fn a_worktree_has_the_stashes_of_its_repository() {
        let files = MemoryFileSystem::new();
        files.add_file(
            "/work/tower/.git",
            "gitdir: /work/main/.git/worktrees/tower\n",
        );
        files.add_file(
            "/work/main/.git/worktrees/tower/HEAD",
            "ref: refs/heads/fix\n",
        );
        files.add_file("/work/main/.git/worktrees/tower/commondir", "../..\n");
        files.add_file(
            "/work/main/.git/worktrees/tower/../../logs/refs/stash",
            "a\n",
        );

        assert_eq!(stash_count(&files, Path::new("/work/tower")), 1);
    }
}
