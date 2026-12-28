//! What the core does for the game (spec 0050): it keeps what the user has reached.

use super::Core;
use crate::game::GameError;

impl Core {
    /// What the user has reached in the game, as the game wrote it. `None` for a new game.
    pub fn game_state(&self) -> Option<String> {
        self.game.state()
    }

    /// Keeps what the user has reached in the game.
    ///
    /// # Errors
    ///
    /// Fails if the text is no state of the game or the file cannot be written.
    pub fn keep_game_state(&self, state: &str) -> Result<(), GameError> {
        self.game.keep(state)
    }
}
