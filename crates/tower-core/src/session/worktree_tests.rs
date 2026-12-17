//! Tests for the worktrees a session makes and what changed in them (spec 0034).

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};

use super::Sessions;
use super::testing::{FakeClaude, RecordedEvents};
use crate::bash_changes::FileChange;
use crate::conversation::Entry;
use crate::file_system::MemoryFileSystem;
use crate::git_stash::FakeGit;
use crate::resume::ResumableSessions;
use crate::running_sessions::FixedRunningSessions;
use crate::worktree::{Worktree, WorktreeReader};

const ID: &str = "id-1";
const FOLDER: &str = "/tmp/wt";
const MAKE: &str = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"git fetch -q && git worktree add --detach /tmp/wt origin/x"}}]}}"#;
const MADE: &str = r#"{"type":"user","message":{"content":[{"tool_use_id":"t1","type":"tool_result","content":"Preparing worktree"}]}}"#;
const EDIT: &str = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t2","name":"Bash","input":{"command":"python3 fix.py /tmp/wt"}}]}}"#;
const EDITED: &str = r#"{"type":"user","message":{"content":[{"tool_use_id":"t2","type":"tool_result","content":"done"}]}}"#;
const DIFF: &str = "diff --git a/a.md b/a.md\n--- a/a.md\n+++ b/a.md\n@@ -1 +1 @@\n-alt\n+neu\n";

struct Setup {
    sessions: Sessions,
    claude: Arc<FakeClaude>,
    events: Arc<RecordedEvents>,
    files: Arc<MemoryFileSystem>,
    clock: Arc<AtomicU32>,
}

/// A session at work whose Git answers for a worktree in `/tmp/wt`, made from `origin/x`,
/// in which `a.md` differs if `changed`.
fn at_work(changed: bool) -> Setup {
    let claude = Arc::new(FakeClaude::new());
    let events = Arc::new(RecordedEvents::default());
    let files = Arc::new(MemoryFileSystem::new());
    files.add_folder(FOLDER);
    let mut git = FakeGit::new();
    git.answer(
        &["rev-parse", "--verify", "--quiet", "origin/x^{commit}"],
        "abc\n",
    );
    git.answer(&["rev-parse", "--show-prefix"], "\n");
    let differing = if changed { "M\0a.md\0" } else { "" };
    git.answer(
        &["diff", "--name-status", "--no-renames", "-z", "abc"],
        differing,
    );
    git.answer(
        &["status", "--porcelain=v1", "-z", "--untracked-files=all"],
        "",
    );
    git.answer(&["status", "--porcelain=v1", "-z", "--ignored"], "");
    git.answer(
        &[
            "--literal-pathspecs",
            "diff",
            "--no-color",
            "--no-ext-diff",
            "abc",
            "--",
            "a.md",
        ],
        DIFF,
    );
    let transcripts = Arc::new(ResumableSessions::new(
        files.clone(),
        Arc::new(FixedRunningSessions::default()),
        PathBuf::from("/home/me/.claude"),
    ));
    let clock = Arc::new(AtomicU32::new(100));
    let now = clock.clone();

    let sessions = Sessions::new(
        claude.clone(),
        events.clone(),
        transcripts,
        Arc::new(|| ID.to_string()),
        Arc::new(move || now.load(Ordering::SeqCst)),
    )
    .with_worktree_reader(WorktreeReader::new(Arc::new(git), files.clone()));
    sessions.start_fresh(Path::new("/work/tower"));
    sessions.send(ID, "Fix it in a worktree").unwrap();

    Setup {
        sessions,
        claude,
        events,
        files,
        clock,
    }
}

/// The worktree as the UI was told about it last.
fn told(setup: &Setup) -> Option<Worktree> {
    let changes = setup.events.conversations.lock().unwrap();
    changes.iter().rev().find_map(|change| {
        change.entries.iter().find_map(|entry| match entry {
            Entry::Tool {
                worktree: Some(worktree),
                ..
            } => Some((**worktree).clone()),
            _ => None,
        })
    })
}

fn times_told(setup: &Setup) -> usize {
    setup.events.conversations.lock().unwrap().len()
}

#[test]
fn a_worktree_is_read_once_the_call_that_made_it_is_done() {
    let setup = at_work(true);
    setup.claude.print(MAKE);

    assert_eq!(told(&setup), None);

    setup.claude.print(MADE);

    let worktree = told(&setup).unwrap();
    assert_eq!(worktree.folder, FOLDER);
    assert_eq!(worktree.start.as_deref(), Some("origin/x"));
    assert_eq!(worktree.read_seconds, Some(100));
    assert!(!worktree.gone);
    let file = &worktree.changes.files[0];
    assert_eq!(file.path, "/tmp/wt/a.md");
    assert_eq!(file.change, FileChange::Edited);
    assert_eq!(file.diff.as_deref(), Some("@@ -1 +1 @@\n-alt\n+neu\n"));
    assert_eq!((worktree.added, worktree.removed), (1, 1));
}

#[test]
fn a_reading_that_finds_nothing_new_is_not_told() {
    let setup = at_work(true);
    setup.claude.print(MAKE);
    setup.claude.print(MADE);
    setup.claude.print(EDIT);
    let before = times_told(&setup);
    setup.clock.store(200, Ordering::SeqCst);

    setup.claude.print(EDITED);

    // Only the outcome of the call is told, not the worktree again.
    assert_eq!(times_told(&setup), before + 1);
    assert_eq!(told(&setup).unwrap().read_seconds, Some(100));
}

#[test]
fn a_worktree_that_is_gone_keeps_what_was_read_last() {
    let setup = at_work(true);
    setup.claude.print(MAKE);
    setup.claude.print(MADE);
    setup.files.remove_folder(Path::new(FOLDER));
    setup.claude.print(EDIT);

    setup.claude.print(EDITED);

    let worktree = told(&setup).unwrap();
    assert!(worktree.gone);
    assert_eq!(worktree.read_seconds, Some(100));
    assert_eq!(worktree.changes.files.len(), 1);
}

#[test]
fn a_worktree_without_changes_is_read_with_none() {
    let setup = at_work(false);
    setup.claude.print(MAKE);

    setup.claude.print(MADE);

    let worktree = told(&setup).unwrap();
    assert_eq!(worktree.changes.files, []);
    assert_eq!(worktree.read_seconds, Some(100));
}

#[test]
fn the_conversation_brings_its_worktrees_as_they_are_now() {
    let setup = at_work(true);
    setup.files.remove_folder(Path::new(FOLDER));
    setup.claude.print(MAKE);
    setup.claude.print(MADE);
    setup.files.add_folder(FOLDER);
    setup.clock.store(300, Ordering::SeqCst);

    let conversation = setup.sessions.conversation(ID).unwrap();

    let worktree = conversation.iter().find_map(|entry| match entry {
        Entry::Tool {
            worktree: Some(worktree),
            ..
        } => Some(worktree.clone()),
        _ => None,
    });
    let worktree = worktree.unwrap();
    assert!(!worktree.gone);
    assert_eq!(worktree.read_seconds, Some(300));
    assert_eq!(worktree.changes.files.len(), 1);
}
