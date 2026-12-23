//! Passes what the core reports on to the UI as window events. The names are part of the
//! interface: the UI listens for exactly these (`ui/src/lib/bridge`).

use tauri::{AppHandle, Emitter};
use tower_core::dictation::DictationEvents;
use tower_core::editing::{EditedFile, EditingEvents};
use tower_core::session::{ConversationChange, Session, SessionEvents};
use tower_core::usage::AccountUsage;

pub const SESSION_CHANGED: &str = "session-changed";
pub const CONVERSATION_CHANGED: &str = "conversation-changed";
pub const SESSION_CLOSED: &str = "session-closed";
/// A session goes on under a new id (`/clear`). The payload names the id it had before.
pub const SESSION_RENEWED: &str = "session-renewed";
/// Claude Code said how much of an account's limits is used. The payload is that account.
pub const USAGE_CHANGED: &str = "usage-changed";
/// The program in a session's terminal wrote to its screen.
pub const TERMINAL_OUTPUT: &str = "terminal-output";
/// The user wants to close the window while sessions are at work. The payload is their number.
pub const QUIT_REQUESTED: &str = "quit-requested";

/// The microphone of a dictation gives sound now.
pub const DICTATION_LISTENING: &str = "dictation-listening";
/// How loud the microphone is. The payload is a number from 0 to 1.
pub const DICTATION_LEVEL: &str = "dictation-level";
/// The recording is as long as it can get.
pub const DICTATION_FULL: &str = "dictation-full";
/// How far the speech model is loaded, in percent. At 100 it is being checked.
pub const DICTATION_MODEL_PROGRESS: &str = "dictation-model-progress";
/// How far the program of a language server is loaded, in percent. At 100 it is being
/// checked.
pub const LANGUAGE_SERVER_PROGRESS: &str = "language-server-progress";

/// Something changed in a folder of the tree of files that is watched (spec 0043).
pub const PROJECT_FILES_CHANGED: &str = "project-files-changed";

/// How a file in the editor stands changed (spec 0044). The payload is that file.
pub const EDITED_FILE_CHANGED: &str = "edited-file-changed";

/// What a terminal wrote, as the UI gets it. The bytes are text with control sequences,
/// cut anywhere, so they go as they are.
#[derive(Debug, Clone, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct TerminalOutput {
    pub session_id: String,
    pub bytes: Vec<u8>,
}

/// A session under its new id, as the UI gets it.
#[derive(Debug, Clone, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionRenewed {
    pub former_id: String,
    pub session: Session,
}

pub struct WindowEvents {
    app: AppHandle,
}

impl WindowEvents {
    pub fn new(app: AppHandle) -> Self {
        Self { app }
    }
}

impl SessionEvents for WindowEvents {
    fn session_changed(&self, session: &Session) {
        // An event that cannot be delivered means the window is gone; nobody is left to tell.
        let _ = self.app.emit(SESSION_CHANGED, session);
    }

    fn conversation_changed(&self, change: &ConversationChange) {
        let _ = self.app.emit(CONVERSATION_CHANGED, change);
    }

    fn session_closed(&self, session_id: &str) {
        let _ = self.app.emit(SESSION_CLOSED, session_id);
    }

    fn session_renewed(&self, former_id: &str, session: &Session) {
        let renewed = SessionRenewed {
            former_id: former_id.to_string(),
            session: session.clone(),
        };
        let _ = self.app.emit(SESSION_RENEWED, renewed);
    }

    fn usage_changed(&self, usage: &AccountUsage) {
        let _ = self.app.emit(USAGE_CHANGED, usage);
    }

    fn terminal_output(&self, session_id: &str, bytes: &[u8]) {
        let output = TerminalOutput {
            session_id: session_id.to_string(),
            bytes: bytes.to_vec(),
        };
        let _ = self.app.emit(TERMINAL_OUTPUT, output);
    }
}

impl EditingEvents for WindowEvents {
    fn edited_file_changed(&self, file: &EditedFile) {
        let _ = self.app.emit(EDITED_FILE_CHANGED, file);
    }
}

impl DictationEvents for WindowEvents {
    fn listening(&self) {
        let _ = self.app.emit(DICTATION_LISTENING, ());
    }

    fn level(&self, level: f64) {
        let _ = self.app.emit(DICTATION_LEVEL, level);
    }

    fn full(&self) {
        let _ = self.app.emit(DICTATION_FULL, ());
    }

    fn model_progress(&self, percent: u32) {
        let _ = self.app.emit(DICTATION_MODEL_PROGRESS, percent);
    }
}
