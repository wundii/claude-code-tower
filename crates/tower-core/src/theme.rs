//! The look of the user interface as data (ADR 0010).
//!
//! A [`Theme`] is a file in `themes/` with named values. The UI turns them into CSS variables
//! and builds its effects on top. No code contains a colour value itself.

mod color;
mod colors;

use std::fmt;

use serde::{Deserialize, Serialize};
use specta::Type;

pub use color::{Color, ColorError};
pub use colors::{FeedbackColors, SignalColors, SurfaceColors, TextColors, ThemeColors};

const DEFAULT: &str = include_str!("../themes/default.toml");

/// A named set of values for the look.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct Theme {
    /// The name the theme is selected by. It is also the file name in `themes/`.
    pub id: String,
    pub colors: ThemeColors,
}

impl Theme {
    /// Reads a theme file.
    ///
    /// # Errors
    ///
    /// Fails if the source is not valid TOML, lacks a value, names one Tower does not know,
    /// or holds a colour that is not of the form `#rrggbb`.
    pub fn from_toml(source: &str) -> Result<Theme, ThemeError> {
        toml::from_str(source).map_err(|error| ThemeError {
            reason: error.to_string(),
        })
    }
}

/// The theme Tower starts with: dark, ink-blue surfaces.
///
/// # Errors
///
/// Fails if the shipped file is broken. The tests rule that out.
pub fn default_theme() -> Result<Theme, ThemeError> {
    Theme::from_toml(DEFAULT)
}

/// A theme file that cannot be read.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ThemeError {
    reason: String,
}

impl fmt::Display for ThemeError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "theme cannot be read: {}", self.reason)
    }
}

impl std::error::Error for ThemeError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_default_theme_can_be_read() {
        let theme = default_theme().unwrap();

        assert_eq!(theme.id, "default");
        assert_eq!(theme.colors.surface.ink.as_hex(), "#0e0717");
        assert_eq!(theme.colors.signal.needs_you.as_hex(), "#ff2e88");
    }

    #[test]
    fn rejects_a_theme_that_lacks_a_value() {
        let source = DEFAULT.replace("ink = \"#0e0717\"\n", "");

        let error = Theme::from_toml(&source).unwrap_err();

        assert!(error.to_string().contains("missing field `ink`"), "{error}");
    }

    #[test]
    fn rejects_a_value_tower_does_not_know() {
        let source = DEFAULT.replace("[colors.text]", "[colors.text]\nunknown = \"#000000\"");

        let error = Theme::from_toml(&source).unwrap_err();

        assert!(
            error.to_string().contains("unknown field `unknown`"),
            "{error}"
        );
    }

    #[test]
    fn rejects_a_value_that_is_not_a_colour() {
        let source = DEFAULT.replace("#0e0717", "blue");

        let error = Theme::from_toml(&source).unwrap_err();

        assert!(
            error.to_string().contains("`blue` is not a colour"),
            "{error}"
        );
    }

    #[test]
    fn the_ui_gets_colours_as_hex_text_under_the_names_of_the_theme_file() {
        let theme = default_theme().unwrap();

        let json = serde_json::to_value(&theme).unwrap();

        assert_eq!(json["colors"]["surface"]["ink"], "#0e0717");
        assert_eq!(json["colors"]["surface"]["line_strong"], "#3a2358");
        assert_eq!(json["colors"]["signal"]["needs_you"], "#ff2e88");
    }
}
