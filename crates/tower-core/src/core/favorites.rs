//! What the core does for the favorites: it keeps an answer together with where it was
//! given, and says whether its conversation can still be shown.

use std::path::Path;

use super::Core;
use crate::favorites::{Favorite, FavoriteError};

impl Core {
    /// The answers the user kept, in all sessions: the pinned ones first, then the one
    /// kept last.
    pub fn favorites(&self) -> Vec<Favorite> {
        self.favorites.list()
    }

    /// Keeps an answer of an open session and returns all favorites.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session or the favorites cannot be written down.
    pub fn add_favorite(
        &self,
        session_id: &str,
        text: &str,
    ) -> Result<Vec<Favorite>, FavoriteError> {
        let places = self.sessions.places();
        let place = places
            .iter()
            .find(|place| place.session_id == session_id)
            .ok_or(FavoriteError::UnknownSession)?;

        self.favorites.add(Favorite {
            session_id: session_id.to_string(),
            project_path: place.folder.to_string_lossy().into_owned(),
            title: place.title.clone(),
            account: place.account.clone(),
            text: text.to_string(),
            kept_seconds: (self.now)(),
            pinned: false,
        })
    }

    /// Removes an answer from the favorites and returns those that are left. The session
    /// need not be open.
    ///
    /// # Errors
    ///
    /// Fails if the favorites cannot be written down.
    pub fn remove_favorite(
        &self,
        session_id: &str,
        text: &str,
    ) -> Result<Vec<Favorite>, FavoriteError> {
        self.favorites.remove(session_id, text)
    }

    /// Pins a favorite, or no longer, and returns all favorites. The session need not be open.
    ///
    /// # Errors
    ///
    /// Fails if the favorites cannot be written down.
    pub fn pin_favorite(
        &self,
        session_id: &str,
        text: &str,
        pinned: bool,
    ) -> Result<Vec<Favorite>, FavoriteError> {
        self.favorites.pin(session_id, text, pinned)
    }

    /// Says whether the session of a favorite can be shown: it is open in Tower, or it can be
    /// taken up again.
    ///
    /// # Errors
    ///
    /// Fails with the reason it cannot be shown.
    pub fn check_favorite(
        &self,
        project: &Path,
        account: &str,
        session_id: &str,
    ) -> Result<(), FavoriteError> {
        if self.sessions.ids().contains(session_id) {
            return Ok(());
        }
        if !self
            .projects()
            .iter()
            .any(|known| Path::new(&known.path) == project)
        {
            return Err(FavoriteError::ProjectGone);
        }

        let transcripts = self.resumable.for_account(account);
        if transcripts.last_active(project, session_id).is_none() {
            return Err(FavoriteError::ConversationGone);
        }
        if transcripts.is_running(session_id) {
            return Err(FavoriteError::RunningOutside);
        }

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::core::Outside;
    use crate::environment::Environment;
    use crate::file_system::MemoryFileSystem;
    use crate::running_sessions::FixedRunningSessions;
    use crate::session::testing::{FakeClaude, RecordedEvents};

    const PROJECT: &str = "/work/tower";

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    fn start(files: &Arc<MemoryFileSystem>) -> Core {
        let outside = Outside {
            file_system: files.clone(),
            running_sessions: Arc::new(FixedRunningSessions::of(&["outside"])),
            claude: Arc::new(FakeClaude::new()),
            git: Arc::new(crate::git_stash::FakeGit::new()),
            programs: Arc::new(crate::programs::RecordingPrograms::default()),
            terminals: Arc::new(crate::terminal::NoTerminals),
            session_events: Arc::new(RecordedEvents::default()),
            new_session_id: Arc::new(|| "id-1".to_string()),
            now: Arc::new(|| 42),
        };

        Core::start(&Home, outside, "1.0.0").unwrap()
    }

    #[test]
    fn an_answer_is_kept_with_where_it_was_given_and_outlives_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let core = start(&files);
        let session = core.start_fresh_session(Path::new(PROJECT));
        core.rename_session(&session.id, "Docs").unwrap();

        core.add_favorite(&session.id, "Use `make`.").unwrap();

        let expected = [Favorite {
            session_id: "id-1".to_string(),
            project_path: PROJECT.to_string(),
            title: Some("Docs".to_string()),
            account: "main".to_string(),
            text: "Use `make`.".to_string(),
            kept_seconds: 42,
            pinned: false,
        }];
        assert_eq!(core.favorites(), expected);
        let again = start(&files);
        assert_eq!(again.favorites(), expected);
        assert_eq!(again.remove_favorite("id-1", "Use `make`."), Ok(Vec::new()));
    }

    #[test]
    fn an_answer_of_a_session_tower_does_not_have_is_not_kept() {
        let core = start(&Arc::new(MemoryFileSystem::new()));

        let kept = core.add_favorite("unknown", "Text");

        assert_eq!(kept, Err(FavoriteError::UnknownSession));
    }

    #[test]
    fn says_whether_the_conversation_of_a_favorite_can_still_be_shown() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder(PROJECT);
        let transcripts = "/home/me/.claude/projects/-work-tower";
        files.add_file(format!("{transcripts}/earlier.jsonl"), "{}");
        files.add_file(format!("{transcripts}/outside.jsonl"), "{}");
        let core = start(&files);
        let project = Path::new(PROJECT);
        let open = core.start_fresh_session(project);

        assert_eq!(core.check_favorite(project, "main", &open.id), Ok(()));
        assert_eq!(
            core.check_favorite(project, "main", "earlier"),
            Err(FavoriteError::ProjectGone)
        );

        core.add_project(project).unwrap();
        assert_eq!(core.check_favorite(project, "main", "earlier"), Ok(()));
        assert_eq!(
            core.check_favorite(project, "main", "deleted"),
            Err(FavoriteError::ConversationGone)
        );
        assert_eq!(
            core.check_favorite(project, "main", "outside"),
            Err(FavoriteError::RunningOutside)
        );
    }
}
