//! What the core does with the files of a session: lists them with their state in Git,
//! shows how one differs from the last commit, discards the change of one, and tells which
//! sessions write to the same files.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use super::Core;
use crate::audio_file::{self, AudioFile};
use crate::file_view;
use crate::git_base;
use crate::git_changes::{self, DiscardError, FileDiff, GitState, GitStatus};
use crate::session::SessionPlace;
use crate::session_files::{
    self, RecentSession, SessionActivity, SessionConflict, SessionFiles, SessionTouches,
};

impl Core {
    /// A sound file for playing it. A relative path is taken from the project folder.
    pub fn audio_file(&self, path: &str, project_path: Option<&Path>) -> AudioFile {
        audio_file::audio_file(self.file_system.as_ref(), project_path, path)
    }

    /// The files a session read, created, changed or deleted, the one touched last first,
    /// then the files of its folder that differ from the last commit without it being known
    /// to have touched them.
    /// `None` if Tower has no such session.
    pub fn session_files(&self, session_id: &str) -> Option<SessionFiles> {
        let places = self.sessions.places();
        let own = places.iter().find(|place| place.session_id == session_id)?;

        let status = git_changes::status(self.git.as_ref(), &own.folder);
        // Only sessions in the same folder can be in the way; the others are not read.
        let others: Vec<SessionTouches> = places
            .iter()
            .filter(|place| place.session_id != session_id && place.folder == own.folder)
            .map(|place| unsettled(touches_of(place), &status))
            .collect();

        let touched = session_files::files(&touches_of(own), &status, &others);
        let changed = git_changes::changed_files(self.git.as_ref(), &own.folder);

        let there = session_files::without_gone(touched, |path| {
            file_view::is_missing(self.file_system.as_ref(), path)
        });
        let mut files = session_files::with_changed(there, &own.folder, &changed);

        let start = git_base::branch_start(self.git.as_ref(), &own.folder);
        if let Some(start) = &start {
            let since = git_changes::files_since(self.git.as_ref(), &own.folder, &start.commit);
            files = session_files::with_branch(files, &own.folder, &status, &since);
        }

        Some(SessionFiles {
            at_work: own.at_work,
            branch_start: start.map(|start| start.name),
            files,
        })
    }

    /// How a file differs from the last commit, or with `since_branch` from where the branch
    /// began, seen from the folder of the session. If
    /// there is no diff, because nothing differs or because Git cannot compare the file, the
    /// edits the session made to it are given along. `None` if there is no such session.
    pub fn session_file_diff(
        &self,
        session_id: &str,
        path: &str,
        since_branch: bool,
    ) -> Option<FileDiff> {
        let places = self.sessions.places();
        let own = places.iter().find(|place| place.session_id == session_id)?;

        let start = since_branch
            .then(|| git_base::branch_start(self.git.as_ref(), &own.folder))
            .flatten();
        let commit = start.map_or_else(|| "HEAD".to_string(), |start| start.commit);

        let compared = session_files::path_in_folder(&own.folder, path).and_then(|inside| {
            git_changes::diff(
                self.git.as_ref(),
                self.file_system.as_ref(),
                &own.folder,
                &inside,
                &commit,
            )
        });
        let mut diff = compared.unwrap_or(FileDiff {
            diff: String::new(),
            language: String::new(),
            image: None,
            missing: false,
            shortened: false,
            compared: false,
            edits: Vec::new(),
        });
        diff.language = file_view::language(Path::new(path)).to_string();
        diff.image = file_view::binary_image(self.file_system.as_ref(), path);
        diff.missing = file_view::is_missing(self.file_system.as_ref(), path);
        if diff.diff.is_empty() {
            // Git has nothing to show, so the session's own edits say what it did.
            diff.edits = own
                .transcripts
                .file_edits(&own.folder, &own.session_id, path);
        }

        Some(diff)
    }

    /// Puts a file of the session back to the state of the last commit. What the file held
    /// is lost. Files Git does not know are never touched.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session, if Claude is working in it, if the session did not
    /// touch the file, if the file has no change against the last commit, or if Git does not
    /// restore it.
    pub fn discard_file_change(&self, session_id: &str, path: &str) -> Result<(), DiscardError> {
        let places = self.sessions.places();
        let own = places
            .iter()
            .find(|place| place.session_id == session_id)
            .ok_or(DiscardError::UnknownSession)?;
        if own.at_work {
            return Err(DiscardError::AtWork);
        }

        let inside =
            session_files::path_in_folder(&own.folder, path).ok_or(DiscardError::NotOfSession)?;
        let whole = session_files::whole_path(&own.folder, path);
        if !touches_of(own).touched_itself(&whole) {
            return Err(DiscardError::NotOfSession);
        }

        git_changes::discard(self.git.as_ref(), &own.folder, &inside)
    }

    /// What each open session of the project folder has been doing: when it was last active
    /// and how many files it changed. In the order of the list of sessions.
    pub fn session_activity(&self, project: &Path) -> Vec<SessionActivity> {
        self.sessions
            .places()
            .iter()
            .filter(|place| place.folder == project)
            .map(|place| SessionActivity {
                session_id: place.session_id.clone(),
                last_active_seconds: place
                    .transcripts
                    .last_active(&place.folder, &place.session_id),
                changed_files: touches_of(place).changed_files(),
            })
            .collect()
    }

    /// Where every open session was left, the one active last first. Those in which nothing
    /// was said yet come at the end, in the order of the list of sessions.
    pub fn recent_sessions(&self) -> Vec<RecentSession> {
        let mut recent: Vec<RecentSession> = self
            .sessions
            .places()
            .iter()
            .map(|place| RecentSession {
                session_id: place.session_id.clone(),
                account: place.account.clone(),
                last_active_seconds: place
                    .transcripts
                    .last_active(&place.folder, &place.session_id),
                last_prompt: place
                    .transcripts
                    .last_prompt(&place.folder, &place.session_id),
            })
            .collect();
        recent.sort_by_key(|session| std::cmp::Reverse(session.last_active_seconds));

        recent
    }

    /// The open sessions that wrote to files another open session in the same folder wrote
    /// to as well. Files that are as in the last commit again do not count: what both wrote
    /// is committed or undone, so nothing is at stake any more.
    pub fn file_conflicts(&self) -> Vec<SessionConflict> {
        let places = self.sessions.places();

        // A session alone in its folder is in nobody's way; its transcript is not read.
        let sessions: Vec<SessionTouches> = places
            .iter()
            .filter(|place| {
                places.iter().any(|other| {
                    other.session_id != place.session_id && other.folder == place.folder
                })
            })
            .map(touches_of)
            .collect();

        // Git is asked once per folder, however many sessions work in it.
        let mut statuses: BTreeMap<PathBuf, GitStatus> = BTreeMap::new();
        let sessions: Vec<SessionTouches> = sessions
            .into_iter()
            .map(|session| {
                let status = statuses
                    .entry(session.folder.clone())
                    .or_insert_with(|| git_changes::status(self.git.as_ref(), &session.folder));
                unsettled(session, status)
            })
            .collect();

        session_files::conflicts(&sessions)
    }
}

/// The session without the writes to files that are as in the last commit again. A file
/// Git cannot tell about, outside the folder or in no repository, stays.
fn unsettled(mut session: SessionTouches, status: &GitStatus) -> SessionTouches {
    let folder = session.folder.clone();
    session.touches.retain(|touch| {
        let settled = session_files::path_in_folder(&folder, &touch.path)
            .is_some_and(|inside| status.state_of(&inside) == GitState::Unchanged);

        !(touch.action.is_write() && settled)
    });

    session
}

/// Reads from the session's transcript what it did to files.
pub(super) fn touches_of(place: &SessionPlace) -> SessionTouches {
    SessionTouches {
        session_id: place.session_id.clone(),
        title: place.title.clone(),
        folder: place.folder.clone(),
        touches: place
            .transcripts
            .file_touches(&place.folder, &place.session_id),
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicU32, Ordering};

    use serde_json::json;

    use super::*;
    use crate::environment::Environment;
    use crate::file_system::MemoryFileSystem;
    use crate::git_changes::GitState;
    use crate::git_stash::FakeGit;
    use crate::running_sessions::FixedRunningSessions;
    use crate::session::testing::{FakeClaude, RecordedEvents};
    use crate::session_files::OtherSession;
    use crate::timeline::FileAction;
    use crate::{Core, Outside};

    const FOLDER: &str = "/work/tower";
    const RESTORE_MAIN: [&str; 5] = [
        "--literal-pathspecs",
        "checkout",
        "HEAD",
        "--",
        "src/main.rs",
    ];

    const DIFF_MAIN: [&str; 7] = [
        "--literal-pathspecs",
        "diff",
        "--no-color",
        "--no-ext-diff",
        "HEAD",
        "--",
        "src/main.rs",
    ];

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    struct Setup {
        core: Core,
        files: Arc<MemoryFileSystem>,
        git: FakeGit,
    }

    /// A core whose sessions get the ids `s1`, `s2` and so on, with this git.
    fn setup(git: FakeGit) -> Setup {
        let files = Arc::new(MemoryFileSystem::new());
        let counter = AtomicU32::new(0);
        let outside = Outside {
            file_system: files.clone(),
            running_sessions: Arc::new(FixedRunningSessions::default()),
            claude: Arc::new(FakeClaude::new()),
            git: Arc::new(git.clone()),
            programs: Arc::new(crate::programs::RecordingPrograms::default()),
            terminals: Arc::new(crate::terminal::NoTerminals),
            session_events: Arc::new(RecordedEvents::default()),
            new_session_id: Arc::new(move || {
                format!("s{}", counter.fetch_add(1, Ordering::SeqCst) + 1)
            }),
            now: Arc::new(|| 0),
        };
        let core = Core::start(&Home, outside, "1.0.0").unwrap();

        Setup { core, files, git }
    }

    /// A git whose repository has these entries in its status.
    fn git_with_status(entries: &[&str]) -> FakeGit {
        let mut git = FakeGit::new();
        git.answer(&["rev-parse", "--show-prefix"], "\n");
        let listed = entries.join("\0") + "\0";
        git.answer(&["status", "--porcelain=v1", "-z", "--ignored"], &listed);
        git
    }

    /// Writes the transcript of a session in the folder: one tool call per pair of tool and
    /// file.
    fn transcript(setup: &Setup, session_id: &str, calls: &[(&str, &str)]) {
        let lines: Vec<String> = calls
            .iter()
            .enumerate()
            .map(|(number, (tool, path))| {
                json!({
                    "type": "assistant",
                    "timestamp": "2026-12-06T12:30:52.123Z",
                    "message": {"content": [
                        {"type": "tool_use", "id": format!("t{number}"), "name": tool,
                         "input": {"file_path": path}},
                    ]},
                })
                .to_string()
            })
            .collect();

        setup.files.add_file(
            format!("/home/me/.claude/projects/-work-tower/{session_id}.jsonl"),
            &lines.join("\n"),
        );
    }

    /// A session in the folder with this transcript; its id is returned.
    fn session_with(setup: &Setup, calls: &[(&str, &str)]) -> String {
        let session = setup.core.start_fresh_session(Path::new(FOLDER));
        transcript(setup, &session.id, calls);

        session.id
    }

    #[test]
    fn lists_the_files_of_a_session_with_their_state_in_git() {
        let setup = setup(git_with_status(&[" M src/main.rs"]));
        setup.files.add_file("/work/tower/Makefile", "");
        setup.files.add_file("/work/tower/src/main.rs", "");
        let id = session_with(
            &setup,
            &[
                ("Read", "/work/tower/Makefile"),
                ("Edit", "/work/tower/src/main.rs"),
            ],
        );

        let listed = setup.core.session_files(&id).unwrap();

        assert!(!listed.at_work);
        let seen: Vec<(&str, &[FileAction], Option<GitState>)> = listed
            .files
            .iter()
            .map(|file| (file.shown_path.as_str(), file.actions.as_slice(), file.git))
            .collect();
        assert_eq!(
            seen,
            [
                (
                    "Makefile",
                    [FileAction::Read].as_slice(),
                    Some(GitState::Unchanged)
                ),
                (
                    "src/main.rs",
                    [FileAction::Changed].as_slice(),
                    Some(GitState::Modified)
                ),
            ]
        );
    }

    #[test]
    fn a_file_moved_away_by_hand_is_not_listed_where_it_was() {
        let setup = setup(git_with_status(&[" D src/tracked.rs", "!! markdown/"]));
        let id = session_with(
            &setup,
            &[
                ("Write", "/work/tower/plan.md"),
                ("Write", "/work/tower/kept.md"),
                ("Edit", "/work/tower/src/tracked.rs"),
            ],
        );
        setup
            .files
            .add_file("/work/tower/markdown/plan.md", "moved");
        setup.files.add_file("/work/tower/kept.md", "there");

        let listed = setup.core.session_files(&id).unwrap();

        // Git misses the tracked one, so its absence is a change of its own.
        assert_eq!(shown_paths(&listed), ["kept.md", "src/tracked.rs"]);
    }

    #[test]
    fn tells_what_changed_since_the_branch_began() {
        let mut git = git_with_status(&[" M src/main.rs"]);
        let commit = "abc";
        git.answer(&["symbolic-ref", "--short", "-q", "HEAD"], "feature\n");
        git.answer(&["merge-base", "HEAD", "refs/heads/main"], commit);
        git.answer(
            &["diff", "--name-status", "--no-renames", "-z", commit],
            "M\0src/main.rs\0A\0docs/new.md\0D\0old.rs\0",
        );
        git.answer(
            &[
                "--literal-pathspecs",
                "diff",
                "--no-color",
                "--no-ext-diff",
                commit,
                "--",
                "docs/new.md",
            ],
            "+since the branch began",
        );
        let setup = setup(git);
        let id = session_with(&setup, &[("Edit", "/work/tower/src/main.rs")]);
        setup.files.add_file("/work/tower/src/main.rs", "");

        let listed = setup.core.session_files(&id).unwrap();
        let diff = setup
            .core
            .session_file_diff(&id, "/work/tower/docs/new.md", true)
            .unwrap();

        assert_eq!(listed.branch_start.as_deref(), Some("main"));
        let seen: Vec<(&str, Option<GitState>)> = listed
            .files
            .iter()
            .map(|file| (file.shown_path.as_str(), file.branch))
            .collect();
        assert_eq!(
            seen,
            [
                ("src/main.rs", Some(GitState::Modified)),
                ("docs/new.md", Some(GitState::Added)),
                ("old.rs", Some(GitState::Deleted)),
            ]
        );
        assert_eq!(diff.diff, "+since the branch began");
    }

    fn shown_paths(listed: &SessionFiles) -> Vec<&str> {
        listed
            .files
            .iter()
            .map(|file| file.shown_path.as_str())
            .collect()
    }

    #[test]
    fn a_session_tower_does_not_have_has_no_files() {
        let setup = setup(FakeGit::new());

        assert_eq!(setup.core.session_files("unknown"), None);
    }

    #[test]
    fn says_that_the_session_is_at_work() {
        let setup = setup(FakeGit::new());
        let id = session_with(&setup, &[]);
        setup.core.send_message(&id, "go on").unwrap();

        let listed = setup.core.session_files(&id).unwrap();

        assert!(listed.at_work);
    }

    #[test]
    fn a_file_names_the_other_session_in_the_folder_that_changed_it_too() {
        let setup = setup(git_with_status(&[" M src/main.rs"]));
        setup.files.add_file("/work/tower/src/main.rs", "");
        let first = session_with(&setup, &[("Edit", "/work/tower/src/main.rs")]);
        let second = session_with(&setup, &[("Edit", "/work/tower/src/main.rs")]);

        let listed = setup.core.session_files(&first).unwrap();

        assert_eq!(
            listed.files[0].also_changed_by,
            [OtherSession {
                session_id: second,
                title: None,
            }]
        );
    }

    #[test]
    fn shows_how_a_file_differs_from_the_last_commit() {
        let mut git = git_with_status(&[" M src/main.rs"]);
        git.answer(&DIFF_MAIN, "-old\n+new\n");
        let setup = setup(git);
        let id = session_with(&setup, &[]);

        let diff = setup
            .core
            .session_file_diff(&id, "/work/tower/src/main.rs", false)
            .unwrap();

        assert_eq!(diff.diff, "-old\n+new\n");
        assert_eq!(diff.edits, Vec::new());
    }

    #[test]
    fn gives_a_picture_as_it_is_now_instead_of_a_diff_git_cannot_show() {
        let setup = setup(git_with_status(&["?? bild.png", "?? skizze.svg"]));
        setup.files.add_file("/work/tower/bild.png", "Man");
        setup.files.add_file("/work/tower/skizze.svg", "<svg/>");
        let id = session_with(&setup, &[]);

        let png = setup
            .core
            .session_file_diff(&id, "/work/tower/bild.png", false);
        let svg = setup
            .core
            .session_file_diff(&id, "/work/tower/skizze.svg", false);
        let gone = setup
            .core
            .session_file_diff(&id, "/work/tower/weg.png", false);

        assert_eq!(
            png.unwrap().image.as_deref(),
            Some("data:image/png;base64,TWFu")
        );
        assert_eq!(svg.unwrap().image, None);
        assert_eq!(gone.unwrap().image, None);
    }

    #[test]
    fn gives_a_picture_that_does_not_differ_from_the_last_commit_as_well() {
        let setup = setup(git_with_status(&[]));
        setup.files.add_file("/work/tower/logo.png", "Man");
        let id = session_with(&setup, &[]);

        let diff = setup
            .core
            .session_file_diff(&id, "/work/tower/logo.png", false)
            .unwrap();

        assert_eq!(diff.diff, "");
        assert_eq!(diff.image.as_deref(), Some("data:image/png;base64,TWFu"));
    }

    #[test]
    fn says_whether_the_file_is_still_there() {
        let setup = setup(git_with_status(&[]));
        setup.files.add_file("/tmp/bild.png", "Man");
        let id = session_with(&setup, &[]);

        let there = setup
            .core
            .session_file_diff(&id, "/tmp/bild.png", false)
            .unwrap();
        let gone = setup
            .core
            .session_file_diff(&id, "/tmp/weg.png", false)
            .unwrap();

        assert!(!there.missing);
        assert!(gone.missing);
        assert!(!gone.compared);
    }

    #[test]
    fn names_the_language_of_the_file_with_its_diff() {
        let setup = setup(git_with_status(&[" M src/main.rs"]));
        let id = session_with(&setup, &[]);

        let rust = setup
            .core
            .session_file_diff(&id, "/work/tower/src/main.rs", false);
        let unknown = setup.core.session_file_diff(&id, "/etc/hosts", false);

        assert_eq!(rust.unwrap().language, "rust");
        assert_eq!(unknown.unwrap().language, "");
    }

    #[test]
    fn tells_what_the_sessions_of_a_folder_have_been_doing() {
        let setup = setup(git_with_status(&[]));
        let id = session_with(
            &setup,
            &[
                ("Edit", "/work/tower/src/main.rs"),
                ("Write", "/work/tower/new.rs"),
                ("Read", "/work/tower/Makefile"),
            ],
        );

        let activity = setup.core.session_activity(Path::new(FOLDER));

        assert_eq!(activity.len(), 1);
        assert_eq!(activity[0].session_id, id);
        assert_eq!(activity[0].changed_files, 2);
        assert!(activity[0].last_active_seconds.is_some());
        assert_eq!(setup.core.session_activity(Path::new("/elsewhere")), []);
    }

    #[test]
    fn tells_where_the_sessions_were_left_the_latest_first() {
        let setup = setup(git_with_status(&[]));
        let at =
            |seconds| std::time::SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(seconds);
        let [unused, older, newer] =
            [(); 3].map(|()| setup.core.start_fresh_session(Path::new(FOLDER)).id);
        for (id, prompt, seconds) in [(&older, "erst", 1_000), (&newer, "dann", 2_000)] {
            setup.files.add_file_modified(
                format!("/home/me/.claude/projects/-work-tower/{id}.jsonl"),
                &json!({"type": "last-prompt", "lastPrompt": prompt}).to_string(),
                at(seconds),
            );
        }

        let recent = setup.core.recent_sessions();

        let ids: Vec<&String> = recent.iter().map(|session| &session.session_id).collect();
        assert_eq!(ids, [&newer, &older, &unused]);
        assert_eq!(recent[0].last_prompt.as_deref(), Some("dann"));
        assert_eq!(recent[0].last_active_seconds, Some(2_000));
        assert_eq!(recent[0].account, "main");
        assert_eq!(recent[2].last_prompt, None);
        assert_eq!(recent[2].last_active_seconds, None);
    }

    #[test]
    fn a_file_that_does_not_differ_comes_with_the_edits_of_the_session() {
        let mut git = git_with_status(&[]);
        git.answer(&DIFF_MAIN, "");
        let setup = setup(git);
        let id = session_with(&setup, &[]);
        let edited = json!({
            "type": "user",
            "message": {"content": [{"type": "tool_result", "tool_use_id": "t1"}]},
            "toolUseResult": {
                "filePath": "/work/tower/src/main.rs",
                "structuredPatch": [
                    {"oldStart": 1, "oldLines": 1, "newStart": 1, "newLines": 1,
                     "lines": ["-old", "+new"]},
                ],
            },
        });
        setup.files.add_file(
            format!("/home/me/.claude/projects/-work-tower/{id}.jsonl"),
            &edited.to_string(),
        );

        let diff = setup
            .core
            .session_file_diff(&id, "/work/tower/src/main.rs", false)
            .unwrap();

        assert_eq!(diff.diff, "");
        assert_eq!(diff.edits.len(), 1);
        assert_eq!(diff.edits[0].tool_id, "t1");
        assert!(
            diff.edits[0]
                .diff
                .ends_with("@@ -1,1 +1,1 @@\n-old\n+new\n")
        );
    }

    #[test]
    fn a_file_outside_the_folder_of_the_session_has_no_diff() {
        let setup = setup(git_with_status(&[]));
        let id = session_with(&setup, &[]);

        let diff = setup
            .core
            .session_file_diff(&id, "/etc/hosts", false)
            .unwrap();

        assert!(!diff.compared);
        assert_eq!(diff.diff, "");
    }

    #[test]
    fn discards_the_change_of_a_file_the_session_touched() {
        let mut git = git_with_status(&[" M src/main.rs"]);
        git.answer(&RESTORE_MAIN, "");
        let setup = setup(git);
        let id = session_with(&setup, &[("Edit", "/work/tower/src/main.rs")]);

        let discarded = setup
            .core
            .discard_file_change(&id, "/work/tower/src/main.rs");

        assert_eq!(discarded, Ok(()));
        assert!(was_restored(&setup));
    }

    #[test]
    fn discards_nothing_while_the_session_is_at_work() {
        let mut git = git_with_status(&[" M src/main.rs"]);
        git.answer(&RESTORE_MAIN, "");
        let setup = setup(git);
        let id = session_with(&setup, &[("Edit", "/work/tower/src/main.rs")]);
        setup.core.send_message(&id, "go on").unwrap();

        let discarded = setup
            .core
            .discard_file_change(&id, "/work/tower/src/main.rs");

        assert_eq!(discarded, Err(DiscardError::AtWork));
        assert!(!was_restored(&setup));
    }

    #[test]
    fn discards_nothing_of_a_file_the_session_did_not_touch() {
        let mut git = git_with_status(&[" M src/main.rs"]);
        git.answer(&RESTORE_MAIN, "");
        let setup = setup(git);
        let id = session_with(&setup, &[("Edit", "/work/tower/src/lib.rs")]);

        let discarded = setup
            .core
            .discard_file_change(&id, "/work/tower/src/main.rs");

        assert_eq!(discarded, Err(DiscardError::NotOfSession));
        assert!(!was_restored(&setup));
    }

    #[test]
    fn discards_nothing_outside_the_folder_of_the_session() {
        let setup = setup(git_with_status(&[]));
        let id = session_with(&setup, &[("Edit", "/etc/hosts")]);

        let discarded = setup.core.discard_file_change(&id, "/etc/hosts");

        assert_eq!(discarded, Err(DiscardError::NotOfSession));
    }

    #[test]
    fn discards_nothing_for_a_session_tower_does_not_have() {
        let setup = setup(FakeGit::new());

        let discarded = setup
            .core
            .discard_file_change("unknown", "/work/tower/a.rs");

        assert_eq!(discarded, Err(DiscardError::UnknownSession));
    }

    #[test]
    fn an_untracked_file_of_the_session_is_not_discarded() {
        let mut git = git_with_status(&["?? src/main.rs"]);
        git.answer(&RESTORE_MAIN, "");
        let setup = setup(git);
        let id = session_with(&setup, &[("Write", "/work/tower/src/main.rs")]);

        let discarded = setup
            .core
            .discard_file_change(&id, "/work/tower/src/main.rs");

        assert_eq!(discarded, Err(DiscardError::NothingToDiscard));
        assert!(!was_restored(&setup));
    }

    #[test]
    fn tells_which_sessions_write_to_the_same_files() {
        let setup = setup(FakeGit::new());
        let first = session_with(&setup, &[("Edit", "/work/tower/src/main.rs")]);
        let second = session_with(&setup, &[("Write", "/work/tower/src/main.rs")]);
        session_with(&setup, &[("Read", "/work/tower/src/main.rs")]);

        let conflicts = setup.core.file_conflicts();

        let seen: Vec<(&str, u32)> = conflicts
            .iter()
            .map(|conflict| (conflict.session_id.as_str(), conflict.files))
            .collect();
        assert_eq!(seen, [(first.as_str(), 1), (second.as_str(), 1)]);
    }

    #[test]
    fn sessions_are_out_of_each_others_way_once_the_file_is_as_in_the_last_commit() {
        let setup = setup(git_with_status(&[" M src/other.rs"]));
        let first = session_with(
            &setup,
            &[
                ("Edit", "/work/tower/src/main.rs"),
                ("Edit", "/work/tower/src/other.rs"),
            ],
        );
        session_with(&setup, &[("Edit", "/work/tower/src/main.rs")]);

        assert_eq!(setup.core.file_conflicts(), []);
        let listed = setup.core.session_files(&first).unwrap();
        assert!(
            listed
                .files
                .iter()
                .all(|file| file.also_changed_by.is_empty())
        );
    }

    #[test]
    fn a_session_alone_in_its_folder_has_no_conflict() {
        let setup = setup(FakeGit::new());
        session_with(&setup, &[("Edit", "/work/tower/src/main.rs")]);

        assert_eq!(setup.core.file_conflicts(), []);
    }

    fn was_restored(setup: &Setup) -> bool {
        let restore: Vec<String> = RESTORE_MAIN.iter().map(ToString::to_string).collect();

        setup.git.runs().contains(&restore)
    }
}
