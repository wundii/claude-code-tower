//! The languages Tower speaks.

use serde::{Deserialize, Serialize};
use specta::Type;

/// A language Tower has a catalog for. For the UI it is the two-letter language code.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
pub enum Locale {
    #[serde(rename = "de")]
    German,
    #[serde(rename = "en")]
    English,
}

impl Locale {
    /// Every supported locale.
    pub const ALL: [Locale; 2] = [Locale::German, Locale::English];

    /// The language a new text is written in first. It fills in where another catalog lacks a
    /// text, and it is used when the user's language is not supported.
    pub const REFERENCE: Locale = Locale::German;

    /// The two-letter language code, which is also the catalog's file name.
    pub const fn code(self) -> &'static str {
        match self {
            Locale::German => "de",
            Locale::English => "en",
        }
    }

    /// Reads a language tag such as `de`, `de-AT` or `de_DE.UTF-8`. Only the language part
    /// counts. Returns `None` for a language Tower does not support.
    pub fn from_tag(tag: &str) -> Option<Locale> {
        let language = tag.split(['_', '-', '.', '@']).next().unwrap_or_default();
        let language = language.to_ascii_lowercase();

        Locale::ALL
            .into_iter()
            .find(|locale| locale.code() == language)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_plain_language_code() {
        assert_eq!(Locale::from_tag("de"), Some(Locale::German));
        assert_eq!(Locale::from_tag("en"), Some(Locale::English));
    }

    #[test]
    fn reads_a_posix_locale_name() {
        assert_eq!(Locale::from_tag("de_DE.UTF-8"), Some(Locale::German));
        assert_eq!(Locale::from_tag("en_US.UTF-8"), Some(Locale::English));
        assert_eq!(Locale::from_tag("de_DE@euro"), Some(Locale::German));
    }

    #[test]
    fn reads_a_bcp47_tag() {
        assert_eq!(Locale::from_tag("de-AT"), Some(Locale::German));
    }

    #[test]
    fn ignores_upper_and_lower_case() {
        assert_eq!(Locale::from_tag("DE"), Some(Locale::German));
    }

    #[test]
    fn returns_none_for_an_unsupported_language() {
        assert_eq!(Locale::from_tag("fr_FR.UTF-8"), None);
        assert_eq!(Locale::from_tag("C"), None);
        assert_eq!(Locale::from_tag(""), None);
    }

    #[test]
    fn every_locale_is_found_by_its_own_code() {
        for locale in Locale::ALL {
            assert_eq!(Locale::from_tag(locale.code()), Some(locale));
        }
    }

    #[test]
    fn the_ui_gets_the_language_code() {
        for locale in Locale::ALL {
            assert_eq!(serde_json::to_value(locale).unwrap(), locale.code());
        }
    }
}
