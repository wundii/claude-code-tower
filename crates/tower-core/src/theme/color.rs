//! A colour, independent of any UI toolkit.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize};
use specta::Type;

/// An opaque colour, written `#rrggbb` in lower case. A value of this type is always valid.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Type)]
pub struct Color(String);

impl Color {
    /// Reads a colour of the form `#rrggbb`. Upper-case digits become lower case.
    ///
    /// # Errors
    ///
    /// Fails for every other form, including the short `#rgb` and names such as `red`.
    pub fn from_hex(text: &str) -> Result<Color, ColorError> {
        let error = || ColorError {
            text: text.to_string(),
        };

        let digits = text.strip_prefix('#').ok_or_else(error)?;
        let only_hex_digits = digits
            .chars()
            .all(|character| character.is_ascii_hexdigit());
        if digits.len() != 6 || !only_hex_digits {
            return Err(error());
        }

        Ok(Color(text.to_ascii_lowercase()))
    }

    /// The colour as `#rrggbb`.
    pub fn as_hex(&self) -> &str {
        &self.0
    }
}

/// Reads the colour from a text and checks it. Written by hand instead of derived, so that no
/// unchecked colour can come out of a theme file.
impl<'de> Deserialize<'de> for Color {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let text = String::deserialize(deserializer)?;

        Color::from_hex(&text).map_err(serde::de::Error::custom)
    }
}

/// A text that is not a colour of the form `#rrggbb`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ColorError {
    text: String,
}

impl fmt::Display for ColorError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "`{}` is not a colour of the form #rrggbb",
            self.text
        )
    }
}

impl std::error::Error for ColorError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_colour() {
        assert_eq!(Color::from_hex("#0f1322").unwrap().as_hex(), "#0f1322");
    }

    #[test]
    fn turns_upper_case_digits_into_lower_case() {
        assert_eq!(Color::from_hex("#FF5C6C").unwrap().as_hex(), "#ff5c6c");
    }

    #[test]
    fn rejects_a_colour_without_the_hash() {
        assert!(Color::from_hex("0f1322").is_err());
    }

    #[test]
    fn rejects_the_wrong_number_of_digits() {
        assert!(Color::from_hex("#fff").is_err());
        assert!(Color::from_hex("#0f13220").is_err());
        assert!(Color::from_hex("#").is_err());
    }

    #[test]
    fn rejects_characters_that_are_not_hex_digits() {
        assert!(Color::from_hex("#0f13zz").is_err());
        assert!(Color::from_hex("#+f1322").is_err());
        assert!(Color::from_hex("#äöü").is_err());
    }

    #[test]
    fn the_error_names_the_text() {
        let error = Color::from_hex("blue").unwrap_err();

        assert_eq!(
            error.to_string(),
            "`blue` is not a colour of the form #rrggbb"
        );
    }
}
