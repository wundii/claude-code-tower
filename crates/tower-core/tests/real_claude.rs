//! Runs sessions against the real Claude Code. Not part of `make test`: it needs `claude`
//! installed and logged in, and it uses a little of the account's quota. Run it with
//! `make test-claude`.

// This whole file is a test; its helpers may panic like tests do.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tower_core::claude_process::{ClaudeCommand, ClaudeLauncher};
use tower_core::claude_question::Question;
use tower_core::conversation::{Answer, Decision, Entry};
use tower_core::dictation::ThreadTimer;
use tower_core::editing::{EditStatus, EditedFile, Editing, EditingEvents, OpenedFile};
use tower_core::environment::ProcessEnvironment;
use tower_core::file_system::LocalFileSystem;
use tower_core::resume::{ResumableSessions, claude_folder};
use tower_core::running_sessions::ClaudeAgentsCommand;
use tower_core::session::testing::RecordedEvents;
use tower_core::session::{SessionState, Sessions};
use tower_core::session_details::PermissionMode;
use tower_core::usage_text;
use tower_core::wall_clock::local_clock;

const PATIENCE: Duration = Duration::from_secs(180);

/// A project folder inside the home folder (Claude Code may refuse to work elsewhere) that
/// takes itself and its transcripts away again.
struct TestProject {
    folder: PathBuf,
    claude: PathBuf,
}

impl TestProject {
    fn new(name: &str) -> Self {
        let home = PathBuf::from(std::env::var("HOME").unwrap());
        let folder = home.join(format!(".cache/tower-test-{name}-{}", std::process::id()));
        // The user's own settings may let Claude Code decide by itself. These tests need it to
        // ask, so the project says so.
        std::fs::create_dir_all(folder.join(".claude")).unwrap();
        std::fs::write(
            folder.join(".claude/settings.json"),
            r#"{"permissions": {"defaultMode": "default"}}"#,
        )
        .unwrap();

        Self {
            folder,
            claude: claude_folder(&ProcessEnvironment).unwrap(),
        }
    }

    fn transcripts(&self) -> Arc<ResumableSessions> {
        Arc::new(ResumableSessions::new(
            Arc::new(LocalFileSystem),
            Arc::new(ClaudeAgentsCommand),
            self.claude.clone(),
        ))
    }

    fn sessions(&self) -> Sessions {
        Sessions::new(
            Arc::new(ClaudeCommand),
            Arc::new(RecordedEvents::default()),
            self.transcripts(),
            Arc::new(|| {
                std::fs::read_to_string("/proc/sys/kernel/random/uuid")
                    .unwrap()
                    .trim()
                    .to_string()
            }),
            Arc::new(|| 0),
        )
    }
}

impl Drop for TestProject {
    fn drop(&mut self) {
        let name: String = self
            .folder
            .to_string_lossy()
            .chars()
            .map(|character| {
                if character.is_ascii_alphanumeric() {
                    character
                } else {
                    '-'
                }
            })
            .collect();
        let _ = std::fs::remove_dir_all(self.claude.join("projects").join(name));
        let _ = std::fs::remove_dir_all(Path::new(&self.folder));
    }
}

fn state(sessions: &Sessions, id: &str) -> SessionState {
    sessions
        .list()
        .into_iter()
        .find(|session| session.id == id)
        .map_or(SessionState::Resting, |session| session.state)
}

fn wait_for(sessions: &Sessions, id: &str, wanted: SessionState) {
    let start = Instant::now();
    while state(sessions, id) != wanted {
        // A turn that is over will not ask any more.
        assert!(
            state(sessions, id) != SessionState::YourTurn,
            "the turn ended before the session got to {wanted:?}: {:#?}",
            sessions.conversation(id)
        );
        assert!(
            start.elapsed() < PATIENCE,
            "the session did not get to {wanted:?}; it is {:?} with {:#?}",
            state(sessions, id),
            sessions.conversation(id)
        );
        std::thread::sleep(Duration::from_millis(200));
    }
}

fn answers(sessions: &Sessions, id: &str) -> Vec<String> {
    sessions
        .conversation(id)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|entry| match entry {
            Entry::Assistant { text, .. } => Some(text.to_lowercase()),
            _ => None,
        })
        .collect()
}

/// The id and tool of the request that waits for the user.
fn open_permission(sessions: &Sessions, id: &str) -> (String, String) {
    sessions
        .conversation(id)
        .unwrap_or_default()
        .into_iter()
        .find_map(|entry| match entry {
            Entry::Permission {
                request_id,
                tool,
                decision: Decision::Open,
                ..
            } => Some((request_id, tool)),
            _ => None,
        })
        .expect("a request for a permission is open")
}

#[test]
#[ignore = "needs the real Claude Code; run with `make test-claude`"]
fn a_session_talks_to_the_real_claude_code_and_can_be_taken_up_again() {
    let project = TestProject::new("talk");

    // A fresh session answers.
    let sessions = project.sessions();
    let session = sessions.start_fresh(&project.folder);
    sessions
        .send(&session.id, "Antworte nur mit dem Wort: eins")
        .unwrap();
    wait_for(&sessions, &session.id, SessionState::YourTurn);
    assert!(
        answers(&sessions, &session.id)
            .iter()
            .any(|text| text.contains("eins"))
    );

    // Tower "restarts": the earlier session is offered, shows its conversation, and goes on.
    drop(sessions);
    let offered = project.transcripts().list(&project.folder, &HashSet::new());
    assert_eq!(offered.len(), 1);
    assert_eq!(offered[0].session_id, session.id);

    let sessions = project.sessions();
    let resumed = sessions.resume(&project.folder, &session.id, &offered[0].title);
    assert!(
        answers(&sessions, &resumed.id)
            .iter()
            .any(|text| text.contains("eins"))
    );

    sessions
        .send(&resumed.id, "Und jetzt nur das Wort: zwei")
        .unwrap();
    wait_for(&sessions, &resumed.id, SessionState::YourTurn);
    assert!(
        answers(&sessions, &resumed.id)
            .iter()
            .any(|text| text.contains("zwei"))
    );

    // Closing ends the process and takes the session away.
    sessions.close(&resumed.id, false).unwrap();
    assert_eq!(sessions.list().len(), 0);
}

#[test]
#[ignore = "needs the real Claude Code; run with `make test-claude`"]
fn the_real_claude_code_asks_before_it_writes_and_follows_the_answer() {
    let project = TestProject::new("permission");
    let sessions = project.sessions();
    let session = sessions.start_fresh(&project.folder);

    // Denied: nothing is written.
    let denied = project.folder.join("nein.txt");
    sessions
        .send(
            &session.id,
            "Lege mit dem Write-Werkzeug die Datei nein.txt mit dem Inhalt x an. Wenn das abgelehnt wird, versuche nichts anderes und antworte nur: abgelehnt",
        )
        .unwrap();
    wait_for(&sessions, &session.id, SessionState::NeedsYou);
    let (request, tool) = open_permission(&sessions, &session.id);
    assert_eq!(tool, "Write");
    sessions
        .decide_permission(&session.id, &request, false)
        .unwrap();
    wait_for(&sessions, &session.id, SessionState::YourTurn);
    assert!(!denied.exists());

    // Allowed: the file is there.
    let allowed = project.folder.join("ja.txt");
    sessions
        .send(
            &session.id,
            "Lege jetzt mit dem Write-Werkzeug die Datei ja.txt mit dem Inhalt x an.",
        )
        .unwrap();
    wait_for(&sessions, &session.id, SessionState::NeedsYou);
    let (request, _) = open_permission(&sessions, &session.id);
    sessions
        .decide_permission(&session.id, &request, true)
        .unwrap();
    wait_for(&sessions, &session.id, SessionState::YourTurn);
    assert!(allowed.exists());
}

#[test]
#[ignore = "needs the real Claude Code; run with `make test-claude`"]
fn the_real_claude_code_gets_the_answer_to_its_question() {
    let project = TestProject::new("question");
    let sessions = project.sessions();
    let session = sessions.start_fresh(&project.folder);

    sessions
        .send(
            &session.id,
            "Frage mich mit dem Werkzeug AskUserQuestion genau eine Frage: Welche Farbe? Optionen: Rot und Blau. Antworte danach nur mit dem Wort, das ich gewählt habe.",
        )
        .unwrap();
    wait_for(&sessions, &session.id, SessionState::NeedsYou);

    let (request, picked) = sessions
        .conversation(&session.id)
        .unwrap_or_default()
        .into_iter()
        .find_map(|entry| match entry {
            Entry::Question {
                request_id,
                questions,
                answer: Answer::Open,
            } => Some((request_id, questions[0].options[1].label.clone())),
            _ => None,
        })
        .expect("Claude's question is open");
    sessions
        .answer_questions(&session.id, &request, &[vec![picked.clone()]])
        .unwrap();
    wait_for(&sessions, &session.id, SessionState::YourTurn);

    assert!(
        answers(&sessions, &session.id)
            .iter()
            .any(|text| text.contains(&picked.to_lowercase())),
        "Claude did not repeat {picked}: {:#?}",
        sessions.conversation(&session.id)
    );
}

/// Remembers how the file in the editor stood.
#[derive(Default)]
struct Seen(Mutex<Vec<EditedFile>>);

impl EditingEvents for Seen {
    fn edited_file_changed(&self, file: &EditedFile) {
        self.0.lock().unwrap().push(file.clone());
    }
}

/// The promise of ADR 0023: what the user typed is in the file before Claude writes, both
/// changes are there afterwards, and saving goes on.
#[test]
#[ignore = "needs the real Claude Code; run with `make test-claude`"]
fn the_real_claude_code_lets_the_editor_save_before_it_writes() {
    let project = TestProject::new("editing");
    let file = project.folder.canonicalize().unwrap().join("zahlen.txt");
    std::fs::write(&file, "eins\nzwei\ndrei\nvier\nfünf\n").unwrap();
    let sessions = project.sessions();
    let seen = Arc::new(Seen::default());
    let editing = Editing::new(
        Arc::new(LocalFileSystem),
        seen.clone(),
        Arc::new(ThreadTimer),
        project.folder.join("drafts"),
    );
    sessions.tell_when_claude_writes(Arc::new(editing.clone()));
    let session = sessions.start_fresh(&project.folder);
    sessions
        .set_permission_mode(&session.id, PermissionMode::AcceptEdits)
        .unwrap();
    let OpenedFile::Text { file: opened, .. } = editing.open(&file) else {
        panic!("the file can be edited");
    };

    sessions
        .send(
            &session.id,
            "Lies zahlen.txt und ersetze dann mit dem Edit-Werkzeug fünf durch FÜNF. Sonst nichts.",
        )
        .unwrap();
    editing.edit(
        &file,
        opened.generation,
        1,
        "EINS\nzwei\ndrei\nvier\nfünf\n".to_string(),
    );
    wait_for(&sessions, &session.id, SessionState::YourTurn);

    assert_eq!(
        std::fs::read_to_string(&file).unwrap(),
        "EINS\nzwei\ndrei\nvier\nFÜNF\n"
    );
    let seen = seen.0.lock().unwrap();
    assert!(
        seen.iter()
            .any(|file| file.status == EditStatus::ClaudeWrites),
        "Claude Code did not ask before it wrote: {seen:#?}"
    );
    let last = seen.last().unwrap();
    assert_eq!(last.status, EditStatus::Saved);
    assert_eq!(last.text.as_deref(), Some("EINS\nzwei\ndrei\nvier\nFÜNF\n"));
}

/// Unlike the tests above this one uses none of the account's quota: Claude Code answers
/// `/usage` without its model.
#[test]
#[ignore = "needs the real Claude Code; run with `make test-claude`"]
fn the_real_claude_code_answers_the_usage_command_with_limits_tower_can_read() {
    const EIGHT_DAYS: u32 = 8 * 24 * 60 * 60;
    let project = TestProject::new("usage");
    let question = Question {
        folder: project.folder.clone(),
        config_folder: None,
        command: "/usage".to_string(),
        resume: None,
    };
    let since_1970 = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap();
    let now = u32::try_from(since_1970.as_secs()).unwrap();

    let answer = ClaudeCommand.ask(&question).unwrap();
    let report = usage_text::report(&answer, now, &local_clock());

    // The numbers are the user's own and stay out of the output.
    let report = report.expect("the answer names no limit Tower can read");
    for limit in [report.five_hour, report.seven_day].into_iter().flatten() {
        assert!(limit.used_percent <= 100);
        assert!(limit.resets_at_seconds + 120 >= now, "the reset is over");
        assert!(
            limit.resets_at_seconds < now + EIGHT_DAYS,
            "the reset is too far away"
        );
    }
}
