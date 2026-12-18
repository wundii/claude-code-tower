//! The format of Tower's file with the open sessions:
//!
//! ```toml
//! [[sessions]]
//! id = "0a1b…"
//! project = "/home/me/work/tower"
//! title = "Projects in the side bar"
//! started = true
//! pinned = false
//! muted = false
//! account = "work"
//! ```
//!
//! `account` is only written for a session that does not run on the account `main`.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::usage::MAIN_ACCOUNT;

#[derive(Debug, Default, Serialize, Deserialize)]
struct SessionFile {
    #[serde(default)]
    sessions: Vec<StoredSession>,
}

/// What Tower remembers of a session across a restart.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StoredSession {
    pub id: String,
    /// The folder of the project the session belongs to.
    pub project: PathBuf,
    pub title: Option<String>,
    /// A message was sent, so Claude Code has a transcript of the session.
    #[serde(default)]
    pub started: bool,
    /// The user pinned the session.
    #[serde(default)]
    pub pinned: bool,
    /// The user muted the session.
    #[serde(default)]
    pub muted: bool,
    /// The name of the account the session runs on. Left out of the file for `main`.
    #[serde(default = "main_account", skip_serializing_if = "is_main_account")]
    pub account: String,
    /// The model the user chose when the session started. Left out where Claude Code's
    /// settings decide.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
}

fn main_account() -> String {
    MAIN_ACCOUNT.to_string()
}

// serde hands the field over by reference.
#[allow(clippy::ptr_arg)]
fn is_main_account(account: &String) -> bool {
    account == MAIN_ACCOUNT
}

/// The sessions in the file, in its order.
pub fn parse(text: &str) -> Result<Vec<StoredSession>, toml::de::Error> {
    let file: SessionFile = toml::from_str(text)?;

    Ok(file.sessions)
}

/// The file's text for these sessions.
pub fn render(sessions: &[StoredSession]) -> Result<String, toml::ser::Error> {
    toml::to_string(&SessionFile {
        sessions: sessions.to_vec(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stored(id: &str, title: Option<&str>, started: bool) -> StoredSession {
        StoredSession {
            id: id.to_string(),
            project: PathBuf::from("/work/with space/ü"),
            title: title.map(str::to_string),
            started,
            pinned: false,
            muted: false,
            account: MAIN_ACCOUNT.to_string(),
            model: None,
        }
    }

    #[test]
    fn reads_back_what_it_rendered() {
        let sessions = vec![
            stored("a", Some("Title \"quoted\""), true),
            stored("b", None, false),
        ];

        let text = render(&sessions).unwrap();

        assert_eq!(parse(&text).unwrap(), sessions);
    }

    #[test]
    fn reads_back_that_a_session_is_pinned_or_muted() {
        let pinned = StoredSession {
            pinned: true,
            ..stored("a", None, true)
        };
        let muted = StoredSession {
            muted: true,
            ..stored("b", None, true)
        };
        let sessions = vec![pinned, muted];

        let text = render(&sessions).unwrap();

        assert_eq!(parse(&text).unwrap(), sessions);
    }

    #[test]
    fn a_session_of_an_older_file_is_neither_pinned_nor_muted() {
        let text = "[[sessions]]\nid = \"a\"\nproject = \"/work\"\nstarted = true\n";

        let sessions = parse(text).unwrap();

        assert!(!sessions[0].pinned);
        assert!(!sessions[0].muted);
    }

    #[test]
    fn reads_back_the_account_a_session_runs_on() {
        let sessions = vec![
            StoredSession {
                account: "work".to_string(),
                ..stored("a", None, true)
            },
            stored("b", None, true),
        ];

        let text = render(&sessions).unwrap();

        assert_eq!(parse(&text).unwrap(), sessions);
        assert_eq!(text.matches("account").count(), 1);
    }

    #[test]
    fn a_session_of_an_older_file_runs_on_main() {
        let text = "[[sessions]]\nid = \"a\"\nproject = \"/work\"\nstarted = true\n";

        let sessions = parse(text).unwrap();

        assert_eq!(sessions[0].account, "main");
    }

    #[test]
    fn an_empty_file_has_no_sessions() {
        assert_eq!(parse("").unwrap(), Vec::new());
    }

    #[test]
    fn a_file_with_another_shape_is_an_error() {
        assert!(parse("sessions = 3").is_err());
    }
}
