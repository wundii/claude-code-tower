//! Tests for sessions that run on another account than `main`.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};

use super::testing::{FakeClaude, RecordedEvents};
use super::{SessionStore, Sessions};
use crate::accounts::Accounts;
use crate::conversation::{Entry, Notice};
use crate::file_system::MemoryFileSystem;
use crate::resume::ResumableSessions;
use crate::running_sessions::FixedRunningSessions;
use crate::terminal::{FakeTerminals, TerminalSize};

const WORK_FOLDER: &str = "/home/me/.claude-work";
const PROJECT: &str = "/work/tower";
const TITLE: &str = r#"{"type":"ai-title","aiTitle":"Earlier"}"#;
const DONE: &str = r#"{"type":"result","subtype":"success","is_error":false}"#;

/// A report of the limits with this share of the five-hour limit used.
fn usage_line(used: &str) -> String {
    format!(
        r#"{{"type":"rate_limit_event","rate_limit_info":{{"unifiedWindows":{{"five_hour":{{"utilization":{used},"resetsAt":500}}}}}}}}"#
    )
}

struct Setup {
    sessions: Sessions,
    claude: Arc<FakeClaude>,
    events: Arc<RecordedEvents>,
    terminals: Arc<FakeTerminals>,
    files: Arc<MemoryFileSystem>,
}

/// Files with the folder of a second account, `work`.
fn files() -> Arc<MemoryFileSystem> {
    let files = Arc::new(MemoryFileSystem::new());
    files.add_folder(WORK_FOLDER);
    files
}

/// Sessions that know the accounts `main` and `work` and remember themselves in `files`, as
/// after a (re)start of Tower.
fn started_with(files: &Arc<MemoryFileSystem>) -> Setup {
    let accounts = Arc::new(Accounts::load(
        files.clone(),
        PathBuf::from("/home/me/.config/tower/accounts.json"),
        PathBuf::from("/home/me/.claude"),
    ));
    if !accounts.knows("work") {
        accounts.add("work", Path::new(WORK_FOLDER)).unwrap();
    }
    let transcripts = Arc::new(
        ResumableSessions::new(
            files.clone(),
            Arc::new(FixedRunningSessions::default()),
            PathBuf::from("/home/me/.claude"),
        )
        .with_accounts(accounts),
    );
    let claude = Arc::new(FakeClaude::new());
    let events = Arc::new(RecordedEvents::default());
    let terminals = Arc::new(FakeTerminals::default());
    let counter = AtomicU32::new(0);

    let sessions = Sessions::restored(
        claude.clone(),
        events.clone(),
        transcripts,
        Arc::new(move || format!("id-{}", counter.fetch_add(1, Ordering::SeqCst) + 1)),
        Arc::new(|| 0),
        SessionStore {
            file_system: files.clone(),
            file: PathBuf::from("/home/me/.config/tower/sessions.toml"),
            usage_file: PathBuf::from("/home/me/.config/tower/usage.json"),
            commands_file: PathBuf::from("/home/me/.config/tower/slash-commands.json"),
        },
    )
    .with_terminals(terminals.clone());

    Setup {
        sessions,
        claude,
        events,
        terminals,
        files: files.clone(),
    }
}

fn setup() -> Setup {
    started_with(&files())
}

#[test]
fn the_process_of_a_session_is_pointed_to_the_folder_of_its_account() {
    let setup = setup();
    let session = setup
        .sessions
        .start_fresh_on("work", Path::new(PROJECT), None);

    setup.sessions.send(&session.id, "Hello").unwrap();

    assert_eq!(
        setup.claude.launches()[0].config_folder,
        Some(PathBuf::from(WORK_FOLDER))
    );
}

#[test]
fn the_process_of_a_session_on_main_is_pointed_nowhere() {
    let setup = setup();
    let session = setup.sessions.start_fresh(Path::new(PROJECT));

    setup.sessions.send(&session.id, "Hello").unwrap();

    assert_eq!(setup.claude.launches()[0].config_folder, None);
}

#[test]
fn the_terminal_of_a_session_is_pointed_to_the_folder_of_its_account() {
    let setup = setup();
    let session = setup
        .sessions
        .start_fresh_on("work", Path::new(PROJECT), None);
    let screen = TerminalSize {
        rows: 24,
        columns: 80,
    };

    setup
        .sessions
        .open_terminal(&session.id, None, screen)
        .unwrap();

    assert_eq!(
        setup.terminals.launches()[0].config_folder,
        Some(PathBuf::from(WORK_FOLDER))
    );
}

#[test]
fn a_session_stays_on_its_account_across_a_restart() {
    let files = files();
    let before = started_with(&files);
    let session = before
        .sessions
        .start_fresh_on("work", Path::new(PROJECT), None);
    before.sessions.send(&session.id, "Hello").unwrap();
    before.sessions.end_processes();

    let after = started_with(&files);
    after.sessions.send(&session.id, "Again").unwrap();

    assert!(after.sessions.uses_account("work"));
    assert_eq!(
        after.claude.launches()[0].config_folder,
        Some(PathBuf::from(WORK_FOLDER))
    );
}

#[test]
fn an_earlier_session_is_read_from_the_folder_of_its_account() {
    let setup = setup();
    setup.files.add_file(
        format!("{WORK_FOLDER}/projects/-work-tower/aaa.jsonl"),
        r#"{"type":"user","message":{"role":"user","content":"From work"}}"#,
    );
    setup.files.add_file(
        "/home/me/.claude/projects/-work-tower/aaa.jsonl",
        r#"{"type":"user","message":{"role":"user","content":"From main"}}"#,
    );

    let session = setup
        .sessions
        .resume_on("work", Path::new(PROJECT), "aaa", "Earlier");

    let conversation = setup.sessions.conversation(&session.id).unwrap();
    let text = format!("{conversation:?}");
    assert!(text.contains("From work"), "{text}");
    assert!(!text.contains("From main"), "{text}");
}

#[test]
fn a_session_that_is_logged_out_names_the_login_for_its_account() {
    const LOGGED_OUT: &str = r#"{"type":"result","is_error":true,"result":"Failed to authenticate: this login reached its time limit"}"#;
    let setup = setup();
    let on_work = setup
        .sessions
        .start_fresh_on("work", Path::new(PROJECT), None);
    setup.sessions.send(&on_work.id, "Hello").unwrap();
    setup.claude.print(LOGGED_OUT);
    let on_main = setup.sessions.start_fresh(Path::new(PROJECT));
    setup.sessions.send(&on_main.id, "Hello").unwrap();
    setup.claude.print(LOGGED_OUT);

    let command_of = |id: &str| {
        let conversation = setup.sessions.conversation(id).unwrap();
        match conversation.last() {
            Some(Entry::Notice {
                notice: Notice::LoginNeeded { command, .. },
            }) => command.clone(),
            other => panic!("no notice about the login: {other:?}"),
        }
    };

    assert_eq!(
        command_of(&on_work.id),
        format!("CLAUDE_CONFIG_DIR='{WORK_FOLDER}' claude auth login")
    );
    assert_eq!(command_of(&on_main.id), "claude auth login");
    let told = setup.events.conversations.lock().unwrap();
    assert!(told.iter().any(|change| change.session_id == on_work.id
        && change.entries.iter().any(|entry| matches!(
            entry,
            Entry::Notice { notice: Notice::LoginNeeded { command, .. } }
                if command.starts_with("CLAUDE_CONFIG_DIR=")
        ))));
}

#[test]
fn the_title_of_a_session_comes_from_the_folder_of_its_account() {
    let setup = setup();
    let session = setup
        .sessions
        .start_fresh_on("work", Path::new(PROJECT), None);
    setup.sessions.send(&session.id, "Hello").unwrap();
    setup.files.add_file(
        format!("{WORK_FOLDER}/projects/-work-tower/{}.jsonl", session.id),
        TITLE,
    );

    setup.claude.print(DONE);

    assert_eq!(setup.sessions.list()[0].title.as_deref(), Some("Earlier"));
}

#[test]
fn a_report_of_the_limits_is_booked_on_the_account_of_its_session() {
    let setup = setup();
    let on_main = setup.sessions.start_fresh(Path::new(PROJECT));
    setup.sessions.send(&on_main.id, "Hello").unwrap();
    setup.claude.print(&usage_line("0.3"));
    let on_work = setup
        .sessions
        .start_fresh_on("work", Path::new(PROJECT), None);
    setup.sessions.send(&on_work.id, "Hello").unwrap();

    setup.claude.print(&usage_line("0.7"));

    let used: Vec<(String, Option<u8>)> = setup
        .sessions
        .usage(0)
        .into_iter()
        .map(|usage| {
            (
                usage.account,
                usage.five_hour.map(|limit| limit.used_percent),
            )
        })
        .collect();
    assert_eq!(
        used,
        [
            ("main".to_string(), Some(30)),
            ("work".to_string(), Some(70))
        ]
    );
    let told = setup.events.usage.lock().unwrap();
    assert_eq!(
        told.last().map(|usage| usage.account.as_str()),
        Some("work")
    );
}

#[test]
fn the_usage_of_every_account_is_known_again_after_a_restart() {
    let files = files();
    let before = started_with(&files);
    let session = before
        .sessions
        .start_fresh_on("work", Path::new(PROJECT), None);
    before.sessions.send(&session.id, "Hello").unwrap();
    before.claude.print(&usage_line("0.7"));

    let after = started_with(&files);

    assert_eq!(after.sessions.usage(0), before.sessions.usage(0));
    assert_eq!(after.sessions.usage(0)[0].account, "work");
}

#[test]
fn the_usage_of_a_forgotten_account_is_gone_also_after_a_restart() {
    let files = files();
    let before = started_with(&files);
    let session = before
        .sessions
        .start_fresh_on("work", Path::new(PROJECT), None);
    before.sessions.send(&session.id, "Hello").unwrap();
    before.claude.print(&usage_line("0.7"));

    before.sessions.forget_usage("work");

    assert_eq!(before.sessions.usage(0), []);
    assert_eq!(started_with(&files).sessions.usage(0), []);
}

#[test]
fn an_account_is_in_use_as_long_as_a_session_runs_on_it() {
    let setup = setup();
    let session = setup
        .sessions
        .start_fresh_on("work", Path::new(PROJECT), None);

    assert!(setup.sessions.uses_account("work"));
    assert!(!setup.sessions.uses_account("main"));

    setup.sessions.close(&session.id, false).unwrap();

    assert!(!setup.sessions.uses_account("work"));
}
