//! Whether the Claude Code on this machine is the newest one, and its update (spec 0041).
//! Tower asks Claude Code for its version and the npm registry for the newest one, and
//! lets Claude Code update itself when the user wants that. It sends nothing about the user.

use std::time::Duration;

use serde::Serialize;
use specta::Type;

use crate::git_process::{GitEnding, run_program};
use crate::update_check::{fetch, numbers};

/// Where the npm registry tells the newest Claude Code.
const LATEST_VERSION: &str = "https://registry.npmjs.org/@anthropic-ai/claude-code/latest";
/// How long Claude Code may take to tell its version.
const VERSION_LIMIT: Duration = Duration::from_secs(10);
/// How long Claude Code may take to update itself: it loads a whole program.
const UPDATE_LIMIT: Duration = Duration::from_secs(300);
/// How much of what Claude Code said about a failed update is told.
const DETAIL_LIMIT: usize = 200;

/// What the check found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ClaudeUpdateState {
    /// The installed Claude Code is the newest one.
    Current,
    /// There is a newer one.
    Available {
        /// The version on this machine, e.g. `2.1.354`.
        installed: String,
        /// The newest version.
        latest: String,
    },
}

/// How an update ended.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ClaudeUpdateOutcome {
    /// A newer Claude Code is installed now.
    Updated {
        /// Its version.
        version: String,
    },
    /// The installed Claude Code is no newer than before.
    Failed {
        /// The last thing Claude Code said about it, if it said anything.
        detail: Option<String>,
    },
}

/// Asks Claude Code for its version and the registry for the newest one. `None` if one of
/// them cannot be found out: no `claude`, offline, an answer that is not understood.
pub fn check() -> Option<ClaudeUpdateState> {
    state_of(&installed()?, &fetch(LATEST_VERSION)?)
}

/// Lets Claude Code update itself and looks at its version again. Takes as long as the
/// update does.
pub fn update() -> ClaudeUpdateOutcome {
    let before = installed();
    let said = match run_program("claude", &["update".to_string()], UPDATE_LIMIT) {
        Ok(run) => format!("{}\n{}", run.stdout, run.stderr),
        Err(error) => error.to_string(),
    };

    outcome_of(before.as_deref(), installed().as_deref(), &said)
}

/// What the registry's answer about the newest Claude Code means for the `installed` one.
/// `None` if the answer is not understood.
pub fn state_of(installed: &str, answer: &str) -> Option<ClaudeUpdateState> {
    let package: serde_json::Value = serde_json::from_str(answer).ok()?;
    let latest = package["version"].as_str()?;

    if numbers(latest)? <= numbers(installed)? {
        return Some(ClaudeUpdateState::Current);
    }

    Some(ClaudeUpdateState::Available {
        installed: installed.to_string(),
        latest: latest.to_string(),
    })
}

/// The version in what `claude --version` prints (`2.1.354 (Claude Code)`).
pub fn installed_of(output: &str) -> Option<String> {
    output
        .split_whitespace()
        .find(|word| numbers(word).is_some())
        .map(str::to_string)
}

/// How an update ended that found the version `before` and left the version `after`, and
/// during which Claude Code said `said`. Only a higher version counts as updated: Claude
/// Code also ends well when it has nothing to do.
pub fn outcome_of(before: Option<&str>, after: Option<&str>, said: &str) -> ClaudeUpdateOutcome {
    let newer = after.filter(|after| {
        let known = before.and_then(numbers).zip(numbers(after));

        known.is_some_and(|(before, after)| after > before)
    });
    if let Some(version) = newer {
        return ClaudeUpdateOutcome::Updated {
            version: version.to_string(),
        };
    }
    let last_line = said.lines().map(str::trim).rfind(|line| !line.is_empty());

    ClaudeUpdateOutcome::Failed {
        detail: last_line.map(|line| line.chars().take(DETAIL_LIMIT).collect()),
    }
}

/// The version of the Claude Code on this machine. `None` if it does not tell one.
fn installed() -> Option<String> {
    let run = run_program("claude", &["--version".to_string()], VERSION_LIMIT).ok()?;

    (run.ending == GitEnding::Succeeded)
        .then(|| installed_of(&run.stdout))
        .flatten()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn failed(detail: Option<&str>) -> ClaudeUpdateOutcome {
        ClaudeUpdateOutcome::Failed {
            detail: detail.map(str::to_string),
        }
    }

    #[test]
    fn a_newer_version_in_the_registry_is_available() {
        assert_eq!(
            state_of("2.1.354", r#"{"name":"x","version":"2.1.360"}"#),
            Some(ClaudeUpdateState::Available {
                installed: "2.1.354".to_string(),
                latest: "2.1.360".to_string(),
            })
        );
    }

    #[test]
    fn the_same_or_an_older_version_means_current() {
        assert_eq!(
            state_of("2.1.354", r#"{"version":"2.1.354"}"#),
            Some(ClaudeUpdateState::Current)
        );
        assert_eq!(
            state_of("2.10.0", r#"{"version":"2.9.9"}"#),
            Some(ClaudeUpdateState::Current)
        );
    }

    #[test]
    fn an_answer_that_is_not_understood_means_nothing() {
        for answer in ["", "<html>", "{}", r#"{"version":"latest"}"#] {
            assert_eq!(state_of("2.1.354", answer), None, "{answer}");
        }
        assert_eq!(state_of("unknown", r#"{"version":"2.1.360"}"#), None);
    }

    #[test]
    fn the_installed_version_is_read_from_what_claude_code_prints() {
        assert_eq!(
            installed_of("2.1.354 (Claude Code)\n"),
            Some("2.1.354".to_string())
        );
        assert_eq!(installed_of("command not found"), None);
        assert_eq!(installed_of(""), None);
    }

    #[test]
    fn a_higher_version_after_the_update_means_updated() {
        assert_eq!(
            outcome_of(Some("2.1.354"), Some("2.1.360"), "Successfully updated\n"),
            ClaudeUpdateOutcome::Updated {
                version: "2.1.360".to_string(),
            }
        );
    }

    #[test]
    fn the_same_version_after_the_update_means_failed_with_the_last_words() {
        let said = "Checking for updates…\n\nClaude Code is up to date (2.1.354)\n\n";

        assert_eq!(
            outcome_of(Some("2.1.354"), Some("2.1.354"), said),
            failed(Some("Claude Code is up to date (2.1.354)"))
        );
    }

    #[test]
    fn a_version_that_cannot_be_read_means_failed() {
        assert_eq!(outcome_of(Some("2.1.354"), None, " \n"), failed(None));
        assert_eq!(
            outcome_of(None, Some("2.1.360"), "no such program"),
            failed(Some("no such program"))
        );
    }

    #[test]
    fn long_last_words_are_cut() {
        let said = "x".repeat(DETAIL_LIMIT + 50);

        assert_eq!(
            outcome_of(Some("2.1.354"), Some("2.1.354"), &said),
            failed(Some(&"x".repeat(DETAIL_LIMIT)))
        );
    }
}
