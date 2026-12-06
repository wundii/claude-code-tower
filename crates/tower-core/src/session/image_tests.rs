//! Tests for messages that carry images.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde_json::{Value, json};

use super::testing::{FakeClaude, RecordedEvents};
use super::{SessionError, SessionState, Sessions};
use crate::composer::ImageAttachment;
use crate::conversation::Entry;
use crate::file_system::MemoryFileSystem;
use crate::resume::ResumableSessions;
use crate::running_sessions::FixedRunningSessions;

const PROJECT: &str = "/work/tower";
const PIXEL: &str = "iVBORw0KGgo=";
const DONE: &str = r#"{"type":"result","subtype":"success","is_error":false}"#;

struct Setup {
    sessions: Sessions,
    claude: Arc<FakeClaude>,
}

fn setup() -> Setup {
    let claude = Arc::new(FakeClaude::new());
    let transcripts = Arc::new(ResumableSessions::new(
        Arc::new(MemoryFileSystem::new()),
        Arc::new(FixedRunningSessions::default()),
        PathBuf::from("/home/me/.claude"),
    ));
    let sessions = Sessions::new(
        claude.clone(),
        Arc::new(RecordedEvents::default()),
        transcripts,
        Arc::new(|| "id-1".to_string()),
        Arc::new(|| 0),
    );

    Setup { sessions, claude }
}

fn image() -> ImageAttachment {
    ImageAttachment {
        media_type: "image/png".to_string(),
        data: PIXEL.to_string(),
    }
}

/// The content of the message in the line that was sent at this place.
fn sent_content(setup: &Setup, position: usize) -> Value {
    let line: Value = serde_json::from_str(&setup.claude.sent()[position]).unwrap();

    line["message"]["content"].clone()
}

fn user_texts(setup: &Setup, session_id: &str) -> Vec<String> {
    setup
        .sessions
        .conversation(session_id)
        .unwrap()
        .into_iter()
        .filter_map(|entry| match entry {
            Entry::User { text, .. } => Some(text),
            _ => None,
        })
        .collect()
}

#[test]
fn a_message_without_images_still_goes_as_plain_text() {
    let setup = setup();
    let session = setup.sessions.start_fresh(Path::new(PROJECT));

    setup.sessions.send(&session.id, "Hello").unwrap();

    assert_eq!(sent_content(&setup, 0), json!("Hello"));
}

#[test]
fn an_image_goes_to_claude_code_as_a_block_after_the_text() {
    let setup = setup();
    let session = setup.sessions.start_fresh(Path::new(PROJECT));

    setup
        .sessions
        .send_with_images(&session.id, "Which colour?", vec![image()])
        .unwrap();

    assert_eq!(
        sent_content(&setup, 0),
        json!([
            {"type": "text", "text": "Which colour?"},
            {"type": "image", "source": {
                "type": "base64", "media_type": "image/png", "data": PIXEL}},
        ])
    );
}

#[test]
fn the_conversation_and_the_title_show_a_mark_instead_of_the_image() {
    let setup = setup();
    let session = setup.sessions.start_fresh(Path::new(PROJECT));

    setup
        .sessions
        .send_with_images(&session.id, "", vec![image(), image()])
        .unwrap();

    assert_eq!(user_texts(&setup, &session.id), ["[Image #1] [Image #2]"]);
    assert_eq!(
        setup.sessions.list()[0].title.as_deref(),
        Some("[Image #1] [Image #2]")
    );
    assert_eq!(setup.sessions.list()[0].state, SessionState::Working);
}

#[test]
fn a_message_with_neither_text_nor_image_is_refused() {
    let setup = setup();
    let session = setup.sessions.start_fresh(Path::new(PROJECT));

    let sent = setup
        .sessions
        .send_with_images(&session.id, "  ", Vec::new());

    assert_eq!(sent, Err(SessionError::EmptyMessage));
    assert_eq!(setup.claude.sent(), Vec::<String>::new());
}

#[test]
fn a_waiting_message_keeps_its_image_until_the_turn_is_over() {
    let setup = setup();
    let session = setup.sessions.start_fresh(Path::new(PROJECT));
    setup.sessions.send(&session.id, "One").unwrap();

    setup
        .sessions
        .send_with_images(&session.id, "And this", vec![image()])
        .unwrap();

    assert_eq!(setup.claude.sent().len(), 1);
    assert_eq!(setup.sessions.list()[0].queued, ["And this\n[Image #1]"]);

    setup.claude.print(DONE);

    assert_eq!(setup.sessions.list()[0].queued, Vec::<String>::new());
    assert_eq!(sent_content(&setup, 1)[1]["type"], "image");
    assert_eq!(
        user_texts(&setup, &session.id),
        ["One", "And this\n[Image #1]"]
    );
}
