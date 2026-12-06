//! Which Claude Code sessions are running on this machine right now, wherever they were
//! started.

use std::collections::HashSet;
use std::process::{Command, Stdio};

use serde::Deserialize;

/// Knows the sessions that are running right now.
pub trait RunningSessions: Send + Sync {
    /// The ids of all running sessions. Empty if that cannot be found out: Tower then treats
    /// no session as running.
    fn session_ids(&self) -> HashSet<String>;
}

/// Asks Claude Code itself: `claude agents --json`.
#[derive(Debug, Clone, Copy, Default)]
pub struct ClaudeAgentsCommand;

impl RunningSessions for ClaudeAgentsCommand {
    fn session_ids(&self) -> HashSet<String> {
        let output = Command::new("claude")
            .args(["agents", "--json"])
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output();

        match output {
            Ok(output) if output.status.success() => {
                parse_session_ids(&String::from_utf8_lossy(&output.stdout))
            }
            _ => HashSet::new(),
        }
    }
}

/// One entry of the list. Claude Code prints more fields; Tower reads only this one.
#[derive(Debug, Deserialize)]
struct Agent {
    #[serde(rename = "sessionId")]
    session_id: Option<String>,
}

/// Reads the session ids from the output of `claude agents --json`. Output of another shape
/// has none.
fn parse_session_ids(json: &str) -> HashSet<String> {
    let agents: Vec<Agent> = serde_json::from_str(json).unwrap_or_default();

    agents
        .into_iter()
        .filter_map(|agent| agent.session_id)
        .collect()
}

/// No session is running. For tests and for the UI's example data.
#[derive(Debug, Clone, Default)]
pub struct FixedRunningSessions(pub HashSet<String>);

impl FixedRunningSessions {
    pub fn of(ids: &[&str]) -> Self {
        Self(ids.iter().map(|id| (*id).to_string()).collect())
    }
}

impl RunningSessions for FixedRunningSessions {
    fn session_ids(&self) -> HashSet<String> {
        self.0.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_session_ids_and_ignores_the_other_fields() {
        let json = r#"[
            {"id": "1", "sessionId": "aaa", "kind": "interactive", "cwd": "/x"},
            {"id": "2", "sessionId": "bbb", "state": "blocked"}
        ]"#;

        assert_eq!(
            parse_session_ids(json),
            FixedRunningSessions::of(&["aaa", "bbb"]).0
        );
    }

    #[test]
    fn skips_an_entry_without_a_session_id() {
        let json = r#"[{"id": "1"}, {"id": "2", "sessionId": "bbb"}]"#;

        assert_eq!(
            parse_session_ids(json),
            FixedRunningSessions::of(&["bbb"]).0
        );
    }

    #[test]
    fn output_of_another_shape_has_no_sessions() {
        assert!(parse_session_ids("").is_empty());
        assert!(parse_session_ids("not json").is_empty());
        assert!(parse_session_ids(r#"{"error": "x"}"#).is_empty());
    }
}
