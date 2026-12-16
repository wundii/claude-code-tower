//! Tests for editing a message that waits until Claude is done.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use super::testing::{FakeClaude, RecordedEvents};
use super::{Session, SessionError, SessionState, Sessions};
use crate::composer::{ImageAttachment, Outgoing};
use crate::file_system::MemoryFileSystem;
use crate::resume::ResumableSessions;
use crate::running_sessions::FixedRunningSessions;

const ID: &str = "id-1";
const DONE: &str = r#"{"type":"result","subtype":"success","is_error":false}"#;

struct Setup {
    sessions: Sessions,
    claude: Arc<FakeClaude>,
}

/// A session that works on "One" while these messages wait.
fn waiting(texts: &[&str]) -> Setup {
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
        Arc::new(|| ID.to_string()),
        Arc::new(|| 0),
    );
    sessions.start_fresh(Path::new("/work/tower"));
    sessions.send(ID, "One").unwrap();
    for text in texts {
        sessions.send(ID, text).unwrap();
    }

    Setup { sessions, claude }
}

fn session(setup: &Setup) -> Session {
    setup.sessions.list().remove(0)
}

fn last_sent(setup: &Setup) -> String {
    setup.claude.sent().last().unwrap().clone()
}

#[test]
fn an_edited_message_goes_to_claude_with_its_new_text() {
    let setup = waiting(&["Two"]);
    setup.sessions.edit_queued(ID, 0, "Two").unwrap();

    setup
        .sessions
        .save_queued(ID, Outgoing::text("Two and a half"))
        .unwrap();

    assert_eq!(session(&setup).queued, ["Two and a half"]);
    assert_eq!(session(&setup).edited, None);

    setup.claude.print(DONE);

    assert!(last_sent(&setup).contains("Two and a half"));
}

#[test]
fn a_message_does_not_leave_while_it_is_edited_nor_do_those_behind_it() {
    let setup = waiting(&["Two", "Three"]);
    setup.sessions.edit_queued(ID, 0, "Two").unwrap();

    setup.claude.print(DONE);

    assert_eq!(setup.claude.sent().len(), 1);
    assert_eq!(session(&setup).queued, ["Two", "Three"]);
    assert_eq!(session(&setup).state, SessionState::YourTurn);
}

#[test]
fn a_message_before_the_edited_one_still_goes_out() {
    let setup = waiting(&["Two", "Three"]);
    setup.sessions.edit_queued(ID, 1, "Three").unwrap();

    setup.claude.print(DONE);

    assert!(last_sent(&setup).contains("Two"));
    assert_eq!(session(&setup).edited.unwrap().index, 0);
}

#[test]
fn a_message_whose_turn_came_meanwhile_goes_out_when_it_is_saved() {
    let setup = waiting(&["Two"]);
    setup.sessions.edit_queued(ID, 0, "Two").unwrap();
    setup.claude.print(DONE);

    setup
        .sessions
        .save_queued(ID, Outgoing::text("Changed"))
        .unwrap();

    assert!(last_sent(&setup).contains("Changed"));
    assert_eq!(session(&setup).state, SessionState::Working);
    assert_eq!(session(&setup).queued, [] as [String; 0]);
}

#[test]
fn a_message_whose_turn_came_meanwhile_goes_out_as_it_was_when_the_edit_is_given_up() {
    let setup = waiting(&["Two"]);
    setup.sessions.edit_queued(ID, 0, "Two").unwrap();
    setup.claude.print(DONE);

    setup.sessions.leave_queued(ID).unwrap();

    assert!(last_sent(&setup).contains("Two"));
    assert_eq!(session(&setup).state, SessionState::Working);
}

#[test]
fn the_next_one_goes_out_when_the_edited_one_that_held_it_up_is_moved_behind_it() {
    let setup = waiting(&["Two", "Three"]);
    setup.sessions.edit_queued(ID, 0, "Two").unwrap();
    setup.claude.print(DONE);

    setup.sessions.move_queued(ID, 1, "Three", 0).unwrap();

    assert!(last_sent(&setup).contains("Three"));
    assert_eq!(session(&setup).queued, ["Two"]);
}

#[test]
fn a_message_claude_got_meanwhile_is_not_edited() {
    let setup = waiting(&["Two", "Three"]);
    setup.claude.print(DONE);

    // The user still saw "Two" first in the line.
    setup.sessions.edit_queued(ID, 0, "Two").unwrap();

    assert_eq!(session(&setup).edited, None);
}

#[test]
fn an_edited_message_needs_text() {
    let setup = waiting(&["Two"]);
    setup.sessions.edit_queued(ID, 0, "Two").unwrap();

    let saved = setup.sessions.save_queued(ID, Outgoing::text("  "));

    assert_eq!(saved, Err(SessionError::EmptyMessage));
    assert_eq!(session(&setup).queued, ["Two"]);
    assert!(session(&setup).edited.is_some());
}

#[test]
fn an_edited_message_comes_back_with_its_images_and_takes_others() {
    let setup = waiting(&[]);
    let image = ImageAttachment {
        media_type: "image/png".to_string(),
        data: "iVBORw0KGgo=".to_string(),
    };
    let message = Outgoing::with_images("Look", vec![image.clone()]);
    setup.sessions.send_composed(ID, message.clone()).unwrap();

    let edited = setup
        .sessions
        .edit_queued(ID, 0, "Look\n[Image #1]")
        .unwrap();
    assert_eq!(edited, Some(message));

    let with_another = Outgoing::with_images("Look here", vec![image.clone(), image]);
    setup.sessions.save_queued(ID, with_another).unwrap();

    assert_eq!(session(&setup).queued, ["Look here\n[Image #1] [Image #2]"]);

    setup.claude.print(DONE);
    assert_eq!(last_sent(&setup).matches(r#""type":"image""#).count(), 2);
}

#[test]
fn an_edited_message_can_be_left_with_an_image_alone() {
    let setup = waiting(&["Two"]);
    let image = ImageAttachment {
        media_type: "image/png".to_string(),
        data: "iVBORw0KGgo=".to_string(),
    };
    setup.sessions.edit_queued(ID, 0, "Two").unwrap();

    let saved = setup
        .sessions
        .save_queued(ID, Outgoing::with_images("", vec![image]));

    assert_eq!(saved, Ok(()));
    assert_eq!(session(&setup).queued, ["[Image #1]"]);
}

#[test]
fn editing_needs_a_known_session() {
    let setup = waiting(&[]);

    let unknown = Err(SessionError::UnknownSession);
    assert_eq!(
        setup.sessions.edit_queued("nobody", 0, "Two"),
        Err(SessionError::UnknownSession)
    );
    assert_eq!(
        setup.sessions.save_queued("nobody", Outgoing::text("Two")),
        unknown
    );
    assert_eq!(setup.sessions.leave_queued("nobody"), unknown);
}
