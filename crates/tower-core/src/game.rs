//! What the user has reached in the game (spec 0050). The game decides what its state looks
//! like; Tower only keeps the text, so that it survives a restart.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::Serialize;
use specta::Type;

use crate::file_system::FileSystem;

/// Far more than a state of the game ever takes. Something larger is a mistake.
const MOST_BYTES: usize = 256 * 1024;

/// Why the state of the game was not kept. What was kept before is still there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum GameError {
    /// The text is no JSON or far too long.
    NotAState,
    /// The file could not be written.
    Storage { reason: String },
}

/// The file with the state of the game.
pub struct KeptGame {
    file_system: Arc<dyn FileSystem>,
    file: PathBuf,
}

impl KeptGame {
    pub fn new(file_system: Arc<dyn FileSystem>, file: &Path) -> Self {
        Self {
            file_system,
            file: file.to_path_buf(),
        }
    }

    /// The state that was kept last. `None` for a new game, also if the file cannot be read.
    pub fn state(&self) -> Option<String> {
        self.file_system
            .read_text(&self.file)
            .ok()
            .flatten()
            .filter(|text| is_state(text))
    }

    /// Keeps the state in the place of the one before.
    ///
    /// # Errors
    ///
    /// Fails if the text is no state of a game or the file cannot be written.
    pub fn keep(&self, state: &str) -> Result<(), GameError> {
        if !is_state(state) {
            return Err(GameError::NotAState);
        }

        self.file_system
            .write_text(&self.file, state)
            .map_err(|error| GameError::Storage {
                reason: format!("{}: {error}", self.file.display()),
            })
    }
}

fn is_state(text: &str) -> bool {
    text.len() <= MOST_BYTES
        && serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(text).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    const FILE: &str = "/home/me/.config/tower/game.json";

    fn kept(files: &Arc<MemoryFileSystem>) -> KeptGame {
        KeptGame::new(files.clone(), Path::new(FILE))
    }

    #[test]
    fn there_is_no_state_before_the_first_game() {
        assert_eq!(kept(&Arc::new(MemoryFileSystem::new())).state(), None);
    }

    #[test]
    fn the_state_is_still_there_after_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());

        kept(&files).keep(r#"{"glimmer":12}"#).unwrap();

        assert_eq!(kept(&files).state().as_deref(), Some(r#"{"glimmer":12}"#));
    }

    #[test]
    fn a_broken_file_is_a_new_game() {
        let files = Arc::new(MemoryFileSystem::new());
        files.write_text(Path::new(FILE), "{\"glimmer\":").unwrap();

        assert_eq!(kept(&files).state(), None);
    }

    #[test]
    fn keeps_nothing_that_is_no_state_and_leaves_the_one_before() {
        let files = Arc::new(MemoryFileSystem::new());
        let game = kept(&files);
        game.keep(r#"{"glimmer":12}"#).unwrap();

        let too_long = format!(r#"{{"text":"{}"}}"#, "a".repeat(MOST_BYTES));

        assert_eq!(game.keep("12"), Err(GameError::NotAState));
        assert_eq!(game.keep(&too_long), Err(GameError::NotAState));
        assert_eq!(game.state().as_deref(), Some(r#"{"glimmer":12}"#));
    }

    #[test]
    fn says_which_file_could_not_be_written() {
        let files = Arc::new(MemoryFileSystem::new());
        files.refuse_writes();

        let error = kept(&files).keep("{}").unwrap_err();

        assert!(matches!(error, GameError::Storage { reason } if reason.starts_with(FILE)));
    }
}
