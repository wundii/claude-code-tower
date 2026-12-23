//! The files of a session: everything it read, created, changed or deleted, what Git says
//! about each now, and which other sessions wrote to the same files.
//!
//! This module only puts together what others found out: the touches come from the
//! transcript ([`crate::timeline::file_touches`]), the states from Git
//! ([`crate::git_changes`]). It follows these readings:
//!
//! - A file is listed once, with everything the session did to it. The file touched last
//!   stands first.
//! - Paths are compared as written, after `.` and `..` are taken out. Links are not followed.
//! - Only files in the session's folder have a state in Git.
//! - Two sessions are in each other's way if both wrote to a file (created, changed or
//!   deleted it). Reading a file another session changes is no conflict.
//! - A file the session deleted is only listed as deleted while it is gone: if the session
//!   wrote it again afterwards, or Git sees it again (new or changed), the deletion is left
//!   out.
//! - A file only known from what changed while a Bash command ran counts as written by the
//!   session, but its change cannot be discarded: somebody else may have made it meanwhile.

use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Component, Path, PathBuf};

use serde::Serialize;
use specta::Type;

use crate::git_changes::{GitState, GitStatus};
use crate::timeline::{FileAction, FileTouch};

/// The files of a session, the one touched last first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionFiles {
    /// Claude is working in the session, so no change can be discarded right now.
    pub at_work: bool,
    /// The branch the one that is checked out was made from. `None` on the main branch and
    /// where that is not known.
    pub branch_start: Option<String>,
    pub files: Vec<SessionFile>,
}

/// One file a session touched, or one that changed in its folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionFile {
    /// The whole path, from the root on.
    pub path: String,
    /// The path as it is shown: from the session's folder on, or whole if it lies elsewhere.
    pub shown_path: String,
    /// What the session did to it, each action once. Empty for a file that differs from the
    /// last commit without the session being known to have touched it.
    pub actions: Vec<FileAction>,
    /// When the session last touched it, in seconds since 1970 (UTC), if that is known.
    pub touched_seconds: Option<u32>,
    /// How it differs from the last commit. `None` for a file outside the session's folder.
    pub git: Option<GitState>,
    /// How it differs from where the branch began, committed or not. `None` if it does not.
    pub branch: Option<GitState>,
    /// Its change can be discarded: Git can bring back what the last commit holds.
    pub discardable: bool,
    /// The other sessions in the same folder that wrote to it, if this session wrote to it
    /// too.
    pub also_changed_by: Vec<OtherSession>,
}

/// What a session has been doing, in two figures for the overview of its project.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionActivity {
    pub session_id: String,
    /// When its transcript was last written, in seconds since 1970 (UTC). `None` for a
    /// session in which nothing was said yet.
    pub last_active_seconds: Option<u32>,
    /// How many files it created, changed or deleted, each counted once.
    pub changed_files: u32,
}

/// Where an open session was left, for the board of the start page and the boarding pass.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RecentSession {
    pub session_id: String,
    /// The name of the account the session runs on.
    pub account: String,
    /// When its transcript was last written, in seconds since 1970 (UTC). `None` for a
    /// session in which nothing was said yet.
    pub last_active_seconds: Option<u32>,
    /// The user's last message, shortened.
    pub last_prompt: Option<String>,
}

/// Another session open in Tower.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OtherSession {
    pub session_id: String,
    /// `None` until the session has something to be named after.
    pub title: Option<String>,
}

/// A session that wrote to files other sessions wrote to as well.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionConflict {
    pub session_id: String,
    /// How many of its files another session wrote to.
    pub files: u32,
    /// The sessions it shares those files with.
    pub others: Vec<OtherSession>,
}

/// What one session open in Tower did to files.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionTouches {
    pub session_id: String,
    pub title: Option<String>,
    /// The folder the session works in. Relative paths are taken from it.
    pub folder: PathBuf,
    pub touches: Vec<FileTouch>,
}

impl SessionTouches {
    /// The whole paths of the files the session wrote to.
    fn written(&self) -> BTreeSet<String> {
        self.touches
            .iter()
            .filter(|touch| touch.action.is_write())
            .map(|touch| whole_path(&self.folder, &touch.path))
            .collect()
    }

    /// Whether a tool call names the file (its whole path), so that it is not only known from
    /// what changed while a Bash command ran.
    pub fn touched_itself(&self, path: &str) -> bool {
        self.touches
            .iter()
            .any(|touch| !touch.during_command && whole_path(&self.folder, &touch.path) == path)
    }

    /// How many files the session wrote to, each counted once.
    pub fn changed_files(&self) -> u32 {
        u32::try_from(self.written().len()).unwrap_or(u32::MAX)
    }

    fn as_other(&self) -> OtherSession {
        OtherSession {
            session_id: self.session_id.clone(),
            title: self.title.clone(),
        }
    }
}

/// The files of a session, the one touched last first. `others` are the other sessions that
/// work in the same folder.
pub fn files(
    session: &SessionTouches,
    status: &GitStatus,
    others: &[SessionTouches],
) -> Vec<SessionFile> {
    let mut by_path: BTreeMap<String, SessionFile> = BTreeMap::new();
    let mut last_writes: BTreeMap<String, (Option<u32>, FileAction)> = BTreeMap::new();
    for touch in &session.touches {
        let path = whole_path(&session.folder, &touch.path);
        if touch.action.is_write() {
            let last = last_writes
                .entry(path.clone())
                .or_insert((touch.at_seconds, touch.action));
            if touch.at_seconds >= last.0 {
                *last = (touch.at_seconds, touch.action);
            }
        }
        let file = by_path
            .entry(path.clone())
            .or_insert_with(|| untouched(&session.folder, path, status));

        if !file.actions.contains(&touch.action) {
            file.actions.push(touch.action);
        }
        file.touched_seconds = file.touched_seconds.max(touch.at_seconds);
    }
    for (path, file) in &mut by_path {
        let deleted_last = last_writes
            .get(path)
            .is_some_and(|(_, action)| *action == FileAction::Deleted);
        if !deleted_last || is_there(file.git) {
            file.actions.retain(|action| *action != FileAction::Deleted);
        }
        file.discardable = file.discardable && session.touched_itself(path);
    }

    let written_by_others: Vec<(OtherSession, BTreeSet<String>)> = others
        .iter()
        .map(|other| (other.as_other(), other.written()))
        .collect();

    let mut files: Vec<SessionFile> = by_path.into_values().collect();
    for file in &mut files {
        file.actions.sort_unstable();
        if file.actions.iter().any(|action| action.is_write()) {
            file.also_changed_by = written_by_others
                .iter()
                .filter(|(_, written)| written.contains(&file.path))
                .map(|(other, _)| other.clone())
                .collect();
        }
    }
    // Stable, so files touched at the same second stay in the order of their paths.
    files.sort_by_key(|file| Reverse(file.touched_seconds));

    files
}

/// Adds the files of the folder that differ from the last commit though the session is not
/// known to have touched them, e.g. because a command in the background wrote them. They have no action, stand after the session's files, and may as
/// well be the work of somebody else. `changed` names them from the folder on.
pub fn with_changed(
    mut files: Vec<SessionFile>,
    folder: &Path,
    changed: &[(String, GitState)],
) -> Vec<SessionFile> {
    let known: BTreeSet<String> = files.iter().map(|file| file.path.clone()).collect();

    for (inside, state) in changed {
        let path = whole_path(folder, inside);
        if known.contains(&path) {
            continue;
        }
        files.push(SessionFile {
            path,
            shown_path: inside.clone(),
            actions: Vec::new(),
            touched_seconds: None,
            git: Some(*state),
            branch: None,
            // Only what the session wrote can be discarded from its view.
            discardable: false,
            also_changed_by: Vec::new(),
        });
    }

    files
}

/// Says of each file how it differs from where the branch began, and adds those the list does
/// not have yet. `since` names them from the folder on.
pub fn with_branch(
    mut files: Vec<SessionFile>,
    folder: &Path,
    status: &GitStatus,
    since: &[(String, GitState)],
) -> Vec<SessionFile> {
    let positions: BTreeMap<String, usize> = files
        .iter()
        .enumerate()
        .map(|(position, file)| (file.path.clone(), position))
        .collect();

    for (inside, state) in since {
        let path = whole_path(folder, inside);
        if let Some(position) = positions.get(&path) {
            files[*position].branch = Some(*state);
            continue;
        }
        files.push(SessionFile {
            branch: Some(*state),
            // Only what the session wrote can be discarded from its view.
            discardable: false,
            ..untouched(folder, path, status)
        });
    }

    files
}

/// Leaves out the files that are no longer where the session touched them, e.g. because the
/// user moved them. One that Git misses or that the session deleted itself stays.
pub fn without_gone(files: Vec<SessionFile>, is_gone: impl Fn(&str) -> bool) -> Vec<SessionFile> {
    files
        .into_iter()
        .filter(|file| {
            file.git == Some(GitState::Deleted)
                || file.actions.contains(&FileAction::Deleted)
                || !is_gone(&file.path)
        })
        .collect()
}

/// The sessions that wrote to files another session in the same folder wrote to as well.
/// Sessions without such a file are left out.
pub fn conflicts(sessions: &[SessionTouches]) -> Vec<SessionConflict> {
    let written: Vec<BTreeSet<String>> = sessions.iter().map(SessionTouches::written).collect();

    let mut conflicts = Vec::new();
    for (position, session) in sessions.iter().enumerate() {
        let mut shared_files = BTreeSet::new();
        let mut others = Vec::new();

        for (other_position, other) in sessions.iter().enumerate() {
            if other_position == position || other.folder != session.folder {
                continue;
            }
            let shared: Vec<&String> = written[position]
                .intersection(&written[other_position])
                .collect();
            if !shared.is_empty() {
                shared_files.extend(shared);
                others.push(other.as_other());
            }
        }

        if !others.is_empty() {
            conflicts.push(SessionConflict {
                session_id: session.session_id.clone(),
                files: u32::try_from(shared_files.len()).unwrap_or(u32::MAX),
                others,
            });
        }
    }

    conflicts
}

/// The path from the folder on, or `None` if it does not lie in the folder. A path that
/// does not start at the root is taken from the folder first.
pub fn path_in_folder(folder: &Path, path: &str) -> Option<String> {
    let whole = whole_path(folder, path);
    let inside = Path::new(&whole).strip_prefix(folder).ok()?;
    let inside = inside.to_string_lossy();

    (!inside.is_empty()).then(|| inside.into_owned())
}

/// A file before anything is known of what the session did to it.
/// Git sees the file in the folder, so it is there, whatever the session did to it.
fn is_there(git: Option<GitState>) -> bool {
    matches!(
        git,
        Some(GitState::Modified | GitState::Added | GitState::Untracked)
    )
}

fn untouched(folder: &Path, path: String, status: &GitStatus) -> SessionFile {
    let inside = path_in_folder(folder, &path);
    let git = inside.as_deref().map(|inside| status.state_of(inside));

    SessionFile {
        shown_path: inside.unwrap_or_else(|| path.clone()),
        path,
        actions: Vec::new(),
        touched_seconds: None,
        git,
        branch: None,
        discardable: git.is_some_and(GitState::can_be_discarded),
        also_changed_by: Vec::new(),
    }
}

/// The path from the root on, without `.` and `..`. A path that does not start at the root
/// is taken from the folder, as tools name files from the folder they work in.
pub(crate) fn whole_path(folder: &Path, path: &str) -> String {
    let mut whole = PathBuf::new();
    for component in folder.join(path).components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                whole.pop();
            }
            other => whole.push(other),
        }
    }

    whole.to_string_lossy().into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git_changes;
    use crate::git_stash::FakeGit;

    const FOLDER: &str = "/work/tower";

    fn touch(path: &str, action: FileAction, at_seconds: u32) -> FileTouch {
        FileTouch {
            path: path.to_string(),
            action,
            at_seconds: Some(at_seconds),
            during_command: false,
        }
    }

    #[test]
    fn a_file_changed_during_a_command_is_changed_but_not_to_be_discarded() {
        let during = |path, at_seconds| FileTouch {
            during_command: true,
            ..touch(path, FileAction::Changed, at_seconds)
        };
        let session = session(
            "one",
            vec![
                touch("/work/tower/edited.rs", FileAction::Changed, 1),
                during("/work/tower/edited.rs", 2),
                during("/work/tower/CHANGELOG.md", 3),
            ],
        );

        let files = files(&session, &status(&[" M CHANGELOG.md", " M edited.rs"]), &[]);

        let seen: Vec<(&str, &[FileAction], bool)> = files
            .iter()
            .map(|file| {
                (
                    file.shown_path.as_str(),
                    file.actions.as_slice(),
                    file.discardable,
                )
            })
            .collect();
        assert_eq!(
            seen,
            [
                ("CHANGELOG.md", &[FileAction::Changed][..], false),
                ("edited.rs", &[FileAction::Changed][..], true),
            ]
        );
        assert_eq!(session.changed_files(), 2);
    }

    fn session(session_id: &str, touches: Vec<FileTouch>) -> SessionTouches {
        SessionTouches {
            session_id: session_id.to_string(),
            title: Some(format!("Session {session_id}")),
            folder: PathBuf::from(FOLDER),
            touches,
        }
    }

    fn other(session_id: &str) -> OtherSession {
        OtherSession {
            session_id: session_id.to_string(),
            title: Some(format!("Session {session_id}")),
        }
    }

    /// The status of a repository with these entries.
    fn status(entries: &[&str]) -> GitStatus {
        let mut git = FakeGit::new();
        git.answer(&["rev-parse", "--show-prefix"], "\n");
        let listed = entries.join("\0") + "\0";
        git.answer(&["status", "--porcelain=v1", "-z", "--ignored"], &listed);

        git_changes::status(&git, Path::new(FOLDER))
    }

    fn no_repository() -> GitStatus {
        git_changes::status(&FakeGit::new(), Path::new(FOLDER))
    }

    fn shown_paths(files: &[SessionFile]) -> Vec<&str> {
        files.iter().map(|file| file.shown_path.as_str()).collect()
    }

    #[test]
    fn counts_each_file_the_session_wrote_to_once() {
        let session = session(
            "a",
            vec![
                touch("/work/tower/src/main.rs", FileAction::Changed, 10),
                touch("src/main.rs", FileAction::Changed, 20),
                touch("/work/tower/new.rs", FileAction::Created, 30),
                touch("/work/tower/Makefile", FileAction::Read, 40),
            ],
        );

        assert_eq!(session.changed_files(), 2);
    }

    #[test]
    fn files_git_names_as_changed_follow_the_ones_of_the_session() {
        let session = session(
            "a",
            vec![touch("/work/tower/src/main.rs", FileAction::Changed, 30)],
        );
        let own = files(&session, &status(&[" M src/main.rs"]), &[]);
        let changed = [
            ("src/main.rs".to_string(), GitState::Modified),
            ("CHANGELOG.md".to_string(), GitState::Modified),
        ];

        let files = with_changed(own, Path::new(FOLDER), &changed);

        assert_eq!(shown_paths(&files), ["src/main.rs", "CHANGELOG.md"]);
        assert_eq!(files[1].path, "/work/tower/CHANGELOG.md");
        assert_eq!(files[1].actions, []);
        assert_eq!(files[1].git, Some(GitState::Modified));
        assert!(!files[1].discardable);
    }

    #[test]
    fn a_file_is_listed_once_with_everything_the_session_did_to_it() {
        let session = session(
            "a",
            vec![
                touch("/work/tower/src/main.rs", FileAction::Changed, 30),
                touch("/work/tower/src/main.rs", FileAction::Read, 10),
                touch("/work/tower/src/main.rs", FileAction::Changed, 20),
            ],
        );

        let files = files(&session, &status(&[]), &[]);

        assert_eq!(files.len(), 1);
        assert_eq!(files[0].actions, [FileAction::Read, FileAction::Changed]);
        assert_eq!(files[0].touched_seconds, Some(30));
    }

    #[test]
    fn a_file_the_session_deleted_is_listed_as_deleted_while_it_is_gone() {
        let session = session(
            "a",
            vec![
                touch("/work/tower/old.rs", FileAction::Read, 10),
                touch("/work/tower/old.rs", FileAction::Deleted, 20),
            ],
        );

        let files = files(&session, &status(&[" D old.rs"]), &[]);

        assert_eq!(files[0].actions, [FileAction::Read, FileAction::Deleted]);
    }

    #[test]
    fn a_file_the_session_deleted_and_git_sees_again_is_not_listed_as_deleted() {
        let session = session(
            "a",
            vec![
                touch("/work/tower/case.xml", FileAction::Created, 10),
                touch("/work/tower/case.xml", FileAction::Deleted, 20),
            ],
        );

        let files = files(&session, &status(&["?? case.xml"]), &[]);

        assert_eq!(files[0].actions, [FileAction::Created]);
        assert_eq!(files[0].git, Some(GitState::Untracked));
    }

    #[test]
    fn a_file_the_session_deleted_and_wrote_again_is_not_listed_as_deleted() {
        let session = session(
            "a",
            vec![
                touch("/work/tower/main.rs", FileAction::Created, 30),
                touch("/work/tower/main.rs", FileAction::Deleted, 20),
            ],
        );

        let files = files(&session, &status(&[]), &[]);

        assert_eq!(files[0].actions, [FileAction::Created]);
    }

    #[test]
    fn the_file_touched_last_stands_first() {
        let session = session(
            "a",
            vec![
                touch("/work/tower/old.rs", FileAction::Read, 10),
                touch("/work/tower/new.rs", FileAction::Read, 30),
                touch("/work/tower/middle.rs", FileAction::Read, 20),
            ],
        );

        let files = files(&session, &status(&[]), &[]);

        assert_eq!(shown_paths(&files), ["new.rs", "middle.rs", "old.rs"]);
    }

    #[test]
    fn a_file_without_a_time_stands_last() {
        let mut timeless = touch("/work/tower/timeless.rs", FileAction::Read, 0);
        timeless.at_seconds = None;
        let session = session(
            "a",
            vec![timeless, touch("/work/tower/a.rs", FileAction::Read, 10)],
        );

        let files = files(&session, &status(&[]), &[]);

        assert_eq!(shown_paths(&files), ["a.rs", "timeless.rs"]);
    }

    #[test]
    fn a_path_is_shown_from_the_folder_on_however_it_was_written() {
        let session = session(
            "a",
            vec![
                touch("/work/tower/src/main.rs", FileAction::Read, 10),
                touch("./src/../src/main.rs", FileAction::Changed, 20),
            ],
        );

        let files = files(&session, &status(&[]), &[]);

        assert_eq!(files.len(), 1);
        assert_eq!(files[0].path, "/work/tower/src/main.rs");
        assert_eq!(files[0].shown_path, "src/main.rs");
    }

    #[test]
    fn a_file_in_the_folder_has_the_state_git_gives_it() {
        let session = session(
            "a",
            vec![
                touch("src/main.rs", FileAction::Changed, 40),
                touch("notes.md", FileAction::Created, 30),
                touch("old.rs", FileAction::Deleted, 20),
                touch("Makefile", FileAction::Read, 10),
            ],
        );

        let files = files(
            &session,
            &status(&[" M src/main.rs", "?? notes.md", " D old.rs"]),
            &[],
        );

        let states: Vec<Option<GitState>> = files.iter().map(|file| file.git).collect();
        assert_eq!(
            states,
            [
                Some(GitState::Modified),
                Some(GitState::Untracked),
                Some(GitState::Deleted),
                Some(GitState::Unchanged),
            ]
        );
    }

    #[test]
    fn only_changed_and_deleted_files_are_discardable() {
        let session = session(
            "a",
            vec![
                touch("src/main.rs", FileAction::Changed, 40),
                touch("notes.md", FileAction::Created, 30),
                touch("old.rs", FileAction::Deleted, 20),
                touch("Makefile", FileAction::Read, 10),
            ],
        );

        let files = files(
            &session,
            &status(&[" M src/main.rs", "?? notes.md", " D old.rs"]),
            &[],
        );

        let discardable: Vec<bool> = files.iter().map(|file| file.discardable).collect();
        assert_eq!(discardable, [true, false, true, false]);
    }

    #[test]
    fn a_file_outside_the_folder_is_listed_whole_and_without_a_state() {
        let session = session("a", vec![touch("/etc/hosts", FileAction::Read, 10)]);

        let files = files(&session, &status(&[]), &[]);

        assert_eq!(files[0].shown_path, "/etc/hosts");
        assert_eq!(files[0].git, None);
        assert!(!files[0].discardable);
    }

    #[test]
    fn a_folder_without_a_repository_says_so_for_its_files() {
        let session = session("a", vec![touch("a.rs", FileAction::Changed, 10)]);

        let files = files(&session, &no_repository(), &[]);

        assert_eq!(files[0].git, Some(GitState::NoRepository));
        assert!(!files[0].discardable);
    }

    #[test]
    fn a_file_names_the_other_sessions_that_wrote_to_it() {
        let own = session("a", vec![touch("src/main.rs", FileAction::Changed, 10)]);
        let others = [
            session(
                "b",
                vec![touch("/work/tower/src/main.rs", FileAction::Deleted, 5)],
            ),
            session("c", vec![touch("src/main.rs", FileAction::Read, 5)]),
            session("d", vec![touch("src/lib.rs", FileAction::Changed, 5)]),
        ];

        let files = files(&own, &status(&[]), &others);

        assert_eq!(files[0].also_changed_by, [other("b")]);
    }

    #[test]
    fn a_file_the_session_only_read_is_in_nobodys_way() {
        let own = session("a", vec![touch("src/main.rs", FileAction::Read, 10)]);
        let others = [session(
            "b",
            vec![touch("src/main.rs", FileAction::Changed, 5)],
        )];

        let files = files(&own, &status(&[]), &others);

        assert_eq!(files[0].also_changed_by, []);
    }

    #[test]
    fn sessions_that_wrote_to_the_same_file_are_in_conflict_with_each_other() {
        let sessions = [
            session(
                "a",
                vec![
                    touch("src/main.rs", FileAction::Changed, 10),
                    touch("src/lib.rs", FileAction::Created, 10),
                    touch("README.md", FileAction::Changed, 10),
                ],
            ),
            session(
                "b",
                vec![
                    touch("src/main.rs", FileAction::Changed, 10),
                    touch("src/lib.rs", FileAction::Deleted, 10),
                ],
            ),
            session("c", vec![touch("src/main.rs", FileAction::Changed, 10)]),
            session("d", vec![touch("src/main.rs", FileAction::Read, 10)]),
        ];

        let conflicts = conflicts(&sessions);

        assert_eq!(
            conflicts,
            [
                SessionConflict {
                    session_id: "a".to_string(),
                    files: 2,
                    others: vec![other("b"), other("c")],
                },
                SessionConflict {
                    session_id: "b".to_string(),
                    files: 2,
                    others: vec![other("a"), other("c")],
                },
                SessionConflict {
                    session_id: "c".to_string(),
                    files: 1,
                    others: vec![other("a"), other("b")],
                },
            ]
        );
    }

    #[test]
    fn sessions_in_different_folders_are_not_in_conflict() {
        let mut elsewhere = session(
            "b",
            vec![touch("/work/tower/src/main.rs", FileAction::Changed, 10)],
        );
        elsewhere.folder = PathBuf::from("/work/tower-worktree");
        let sessions = [
            session("a", vec![touch("src/main.rs", FileAction::Changed, 10)]),
            elsewhere,
        ];

        let conflicts = conflicts(&sessions);

        assert_eq!(conflicts, []);
    }

    #[test]
    fn the_path_in_the_folder_is_none_for_a_path_elsewhere_and_for_the_folder_itself() {
        let folder = Path::new(FOLDER);

        assert_eq!(
            path_in_folder(folder, "/work/tower/src/a.rs"),
            Some("src/a.rs".to_string())
        );
        assert_eq!(
            path_in_folder(folder, "src/a.rs"),
            Some("src/a.rs".to_string())
        );
        assert_eq!(path_in_folder(folder, "/work/other/a.rs"), None);
        assert_eq!(path_in_folder(folder, "../other/a.rs"), None);
        assert_eq!(path_in_folder(folder, "/work/tower"), None);
    }
}
