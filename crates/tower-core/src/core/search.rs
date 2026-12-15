//! What the core does for the search over all sessions.

use std::path::PathBuf;

use super::Core;
use crate::resume::search::SearchResult;

impl Core {
    /// Looks for the text in the sessions of all projects, on all accounts: in what the user
    /// wrote, in what Claude answered and in the titles, and with `with_tools` in the tool
    /// calls, too. The most recently active session comes first.
    pub fn search(&self, text: &str, with_tools: bool) -> SearchResult {
        let projects: Vec<PathBuf> = self
            .projects()
            .into_iter()
            .map(|project| PathBuf::from(project.path))
            .collect();

        self.resumable.search(&projects, text, with_tools)
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;
    use std::sync::Arc;

    use super::*;
    use crate::core::Outside;
    use crate::environment::Environment;
    use crate::file_system::MemoryFileSystem;
    use crate::resume::search::Speaker;
    use crate::running_sessions::FixedRunningSessions;
    use crate::session::testing::{FakeClaude, RecordedEvents};

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    fn start(files: &Arc<MemoryFileSystem>) -> Core {
        let outside = Outside {
            file_system: files.clone(),
            running_sessions: Arc::new(FixedRunningSessions::default()),
            claude: Arc::new(FakeClaude::new()),
            git: Arc::new(crate::git_stash::FakeGit::new()),
            programs: Arc::new(crate::programs::RecordingPrograms::default()),
            terminals: Arc::new(crate::terminal::NoTerminals),
            session_events: Arc::new(RecordedEvents::default()),
            new_session_id: Arc::new(|| "id-1".to_string()),
            now: Arc::new(|| 0),
        };

        Core::start(&Home, outside, "1.0.0").unwrap()
    }

    const MESSAGE: &str = r#"{"type":"user","timestamp":"2026-12-06T10:00:00.000Z","message":{"content":"deploy the shop"}}"#;

    #[test]
    fn searches_the_sessions_of_towers_projects_and_of_no_other_folder() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder("/work/tower");
        files.add_file("/home/me/.claude/projects/-work-tower/aaa.jsonl", MESSAGE);
        files.add_file("/home/me/.claude/projects/-work-other/bbb.jsonl", MESSAGE);
        let core = start(&files);
        core.add_project(Path::new("/work/tower")).unwrap();

        let result = core.search("DEPLOY", false);

        assert_eq!(result.sessions.len(), 1);
        assert_eq!(result.sessions[0].session_id, "aaa");
        assert_eq!(result.sessions[0].project_path, "/work/tower");
        // Without a title of its own the session is called by its first message.
        let who: Vec<Speaker> = result.sessions[0].hits.iter().map(|hit| hit.who).collect();
        assert_eq!(who, [Speaker::Title, Speaker::You]);
    }

    #[test]
    fn finds_a_session_that_is_open_in_tower_too() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder("/work/tower");
        files.add_file("/home/me/.claude/projects/-work-tower/aaa.jsonl", MESSAGE);
        let core = start(&files);
        core.add_project(Path::new("/work/tower")).unwrap();
        core.resume_session(Path::new("/work/tower"), "aaa", "Shop");

        assert_eq!(core.search("deploy", false).sessions.len(), 1);
    }
}
