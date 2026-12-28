//! The commands Tower takes itself when a message starts with `/`. They never reach Claude
//! Code: Tower does what they say at once.

use serde::Serialize;
use specta::Type;

use crate::i18n::{TextKey, Texts};
use crate::slash_commands::SlashCommand;

/// Where the user's account at Claude is shown and set.
const ACCOUNT_PAGE: &str = "https://claude.ai/new#settings/account";

/// One command of Tower's own.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TowerCommand {
    /// Opens the user's account at Claude in the browser.
    ClaudeAccount,
    /// Opens the game for the time Claude works (spec 0050).
    Game,
}

/// What a command does once it is run.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Effect {
    /// Opens an address on the web in the user's browser.
    OpenLink(&'static str),
    /// Leaves it to the window to show the game.
    ShowGame,
}

/// What became of a command, for the window that ran it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CommandOutcome {
    /// Tower did it. The window has nothing to do.
    Done,
    /// The window shows the game.
    ShowGame,
    /// Tower has no such command or could not do it.
    Failed,
}

impl TowerCommand {
    /// All of them, in the order they are offered.
    pub const ALL: [TowerCommand; 2] = [TowerCommand::ClaudeAccount, TowerCommand::Game];

    /// The command with this name, without the slash. `None` if Tower has no such command.
    pub fn named(name: &str) -> Option<TowerCommand> {
        Self::ALL.into_iter().find(|command| command.name() == name)
    }

    /// Its name, without the slash.
    pub fn name(self) -> &'static str {
        match self {
            TowerCommand::ClaudeAccount => "claude:account",
            TowerCommand::Game => "tower:game",
        }
    }

    pub fn effect(self) -> Effect {
        match self {
            TowerCommand::ClaudeAccount => Effect::OpenLink(ACCOUNT_PAGE),
            TowerCommand::Game => Effect::ShowGame,
        }
    }

    /// The text that says what it does.
    fn description(self) -> TextKey {
        match self {
            TowerCommand::ClaudeAccount => TextKey::ConsoleCommandsClaudeAccount,
            TowerCommand::Game => TextKey::ConsoleCommandsGame,
        }
    }

    fn offered(self, texts: &Texts) -> SlashCommand {
        SlashCommand {
            name: self.name().to_string(),
            description: Some(texts.text(self.description()).to_string()),
            skill: false,
            terminal: false,
            tower: true,
            arguments: Vec::new(),
            file: None,
        }
    }
}

/// Tower's own commands before those of a session. A command of the session that is named
/// like one of Tower's is left out: Tower takes the name.
pub fn before(texts: &Texts, of_session: Vec<SlashCommand>) -> Vec<SlashCommand> {
    let others = of_session
        .into_iter()
        .filter(|command| TowerCommand::named(&command.name).is_none());

    TowerCommand::ALL
        .into_iter()
        .map(|command| command.offered(texts))
        .chain(others)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::i18n::Locale;

    fn texts() -> Texts {
        Texts::embedded(Locale::German).unwrap()
    }

    fn of_session(name: &str) -> SlashCommand {
        SlashCommand {
            name: name.to_string(),
            description: None,
            skill: false,
            terminal: false,
            tower: false,
            arguments: Vec::new(),
            file: None,
        }
    }

    #[test]
    fn finds_a_command_by_its_name() {
        assert_eq!(
            TowerCommand::named("claude:account"),
            Some(TowerCommand::ClaudeAccount)
        );
    }

    #[test]
    fn knows_no_command_of_claude_code() {
        assert_eq!(TowerCommand::named("compact"), None);
    }

    #[test]
    fn the_account_command_opens_the_account_at_claude() {
        let effect = TowerCommand::ClaudeAccount.effect();

        assert_eq!(
            effect,
            Effect::OpenLink("https://claude.ai/new#settings/account")
        );
    }

    #[test]
    fn the_game_command_leaves_the_game_to_the_window() {
        let command = TowerCommand::named("tower:game").unwrap();

        assert_eq!(command.effect(), Effect::ShowGame);
    }

    #[test]
    fn offers_its_own_commands_before_those_of_the_session() {
        let commands = before(&texts(), vec![of_session("compact")]);

        let names: Vec<&str> = commands
            .iter()
            .map(|command| command.name.as_str())
            .collect();
        assert_eq!(names, ["claude:account", "tower:game", "compact"]);
    }

    #[test]
    fn its_own_commands_say_what_they_do_and_that_they_are_towers() {
        let commands = before(&texts(), Vec::new());

        assert!(commands[0].tower);
        assert_eq!(
            commands[0].description.as_deref(),
            Some(texts().text(TextKey::ConsoleCommandsClaudeAccount))
        );
    }

    #[test]
    fn leaves_out_a_command_of_the_session_with_a_name_of_towers() {
        let commands = before(&texts(), vec![of_session("claude:account")]);

        assert_eq!(commands.len(), TowerCommand::ALL.len());
        assert!(commands.iter().all(|command| command.tower));
    }
}
