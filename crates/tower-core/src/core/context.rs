//! What the core does to tell what fills the context of a session (spec 0040): it asks Claude
//! Code with `/context` about the session as it lies in its transcript, in a process of its
//! own, and reads the answer.

use super::Core;
use crate::context_usage::{self, CONTEXT_COMMAND, ContextError, ContextUsage};

impl Core {
    /// What fills the context of the session, as far as its transcript goes.
    ///
    /// # Errors
    ///
    /// Fails if Tower has no such session, if the session has no transcript yet, if Claude
    /// Code cannot be asked, or if its answer cannot be read.
    pub fn session_context(&self, session_id: &str) -> Result<ContextUsage, ContextError> {
        let question = self
            .sessions
            .question_about(session_id, CONTEXT_COMMAND)
            .ok_or(ContextError::UnknownSession)?
            .ok_or(ContextError::NoConversation)?;
        let answer = self
            .claude
            .ask(&question)
            .map_err(|error| ContextError::NotAsked {
                reason: error.to_string(),
            })?;
        if answer.contains("No conversation found") {
            return Err(ContextError::NoConversation);
        }

        context_usage::of_stream(&answer).ok_or_else(|| ContextError::NotUnderstood {
            reason: context_usage::unreadable(&answer),
        })
    }
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};
    use std::sync::Arc;

    use super::*;
    use crate::claude_question::Question;
    use crate::core::Outside;
    use crate::environment::Environment;
    use crate::file_system::MemoryFileSystem;
    use crate::running_sessions::FixedRunningSessions;
    use crate::session::testing::{FakeClaude, RecordedEvents};

    const PROJECT: &str = "/home/me/projekt";
    const ANSWER: &str = "## Context Usage\n\n**Model:** claude-opus-5-5\n\
        **Tokens:** 78.3k / 400k (20%)\n\n### Estimated usage by category\n\n\
        | Category | Tokens | Percentage |\n|---|---|---|\n| Messages | 49.4k | 12.4% |\n";

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    fn start() -> (Core, Arc<FakeClaude>) {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder(PROJECT);
        let claude = Arc::new(FakeClaude::new());
        let outside = Outside {
            file_system: files,
            running_sessions: Arc::new(FixedRunningSessions::default()),
            claude: claude.clone(),
            git: Arc::new(crate::git_stash::FakeGit::new()),
            programs: Arc::new(crate::programs::RecordingPrograms::default()),
            terminals: Arc::new(crate::terminal::NoTerminals),
            session_events: Arc::new(RecordedEvents::default()),
            new_session_id: Arc::new(|| "new-id".to_string()),
            now: Arc::new(|| 0),
        };

        (Core::start(&Home, outside, "1.0.0").unwrap(), claude)
    }

    #[test]
    fn asks_about_the_session_in_its_folder_and_reads_the_answer() {
        let (core, claude) = start();
        claude.answer_with(&format!(
            "{}\n{}\n",
            serde_json::json!({"type": "system", "subtype": "init", "tools": ["Bash"]}),
            serde_json::json!({"type": "result", "result": ANSWER})
        ));
        core.resume_session(Path::new(PROJECT), "s1", "Alt");

        let usage = core.session_context("s1").unwrap();

        assert_eq!(usage.tokens, 78_300);
        assert_eq!(usage.categories[0].name, "Messages");
        assert_eq!(usage.tools, ["Bash"]);
        assert_eq!(
            claude.asked(),
            [Question {
                folder: PathBuf::from(PROJECT),
                config_folder: None,
                command: "/context".to_string(),
                resume: Some("s1".to_string()),
            }]
        );
        assert_eq!(claude.launches(), []);
    }

    #[test]
    fn a_session_without_a_message_has_no_context_to_tell_yet() {
        let (core, claude) = start();
        let session = core.start_fresh_session(Path::new(PROJECT));

        assert_eq!(
            core.session_context(&session.id),
            Err(ContextError::NoConversation)
        );
        assert_eq!(claude.asked(), []);
    }

    #[test]
    fn an_unknown_session_and_an_answer_without_tokens_are_errors() {
        let (core, claude) = start();
        claude.answer_with("Something else");
        core.resume_session(Path::new(PROJECT), "s1", "Alt");

        assert_eq!(
            core.session_context("s9"),
            Err(ContextError::UnknownSession)
        );
        assert_eq!(
            core.session_context("s1"),
            Err(ContextError::NotUnderstood {
                reason: "Something else".to_string()
            })
        );
    }
}
