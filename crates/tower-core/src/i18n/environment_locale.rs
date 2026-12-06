//! The user's language, read from the environment variables a POSIX system sets.

use super::Locale;
use crate::environment::Environment;

/// GNU's list of preferred languages, most wanted first, separated by colons (`de:en`).
const LANGUAGE_LIST: &str = "LANGUAGE";

/// The locale variables for messages, in the order POSIX gives them: the first one that is set
/// decides.
const LOCALE_VARIABLES: [&str; 3] = ["LC_ALL", "LC_MESSAGES", "LANG"];

/// The user's language according to the environment, or [`Locale::REFERENCE`] if the
/// environment names none that Tower supports.
pub fn locale_from_environment(environment: &dyn Environment) -> Locale {
    if let Some(locale) = first_supported_language(environment) {
        return locale;
    }

    if let Some(locale) = locale_of_first_set_variable(environment) {
        return locale;
    }

    Locale::REFERENCE
}

fn first_supported_language(environment: &dyn Environment) -> Option<Locale> {
    let list = environment.variable(LANGUAGE_LIST)?;

    list.split(':').find_map(Locale::from_tag)
}

fn locale_of_first_set_variable(environment: &dyn Environment) -> Option<Locale> {
    for name in LOCALE_VARIABLES {
        let value = environment.variable(name).unwrap_or_default();
        if !value.is_empty() {
            return Locale::from_tag(&value);
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;

    struct FixedEnvironment(HashMap<&'static str, &'static str>);

    impl FixedEnvironment {
        fn with(variables: &[(&'static str, &'static str)]) -> Self {
            Self(variables.iter().copied().collect())
        }
    }

    impl Environment for FixedEnvironment {
        fn variable(&self, name: &str) -> Option<String> {
            self.0.get(name).map(ToString::to_string)
        }
    }

    #[test]
    fn falls_back_to_the_reference_language_in_an_empty_environment() {
        let environment = FixedEnvironment::with(&[]);

        assert_eq!(locale_from_environment(&environment), Locale::REFERENCE);
    }

    #[test]
    fn reads_lang() {
        let environment = FixedEnvironment::with(&[("LANG", "en_US.UTF-8")]);

        assert_eq!(locale_from_environment(&environment), Locale::English);
    }

    #[test]
    fn lc_messages_wins_over_lang() {
        let environment =
            FixedEnvironment::with(&[("LANG", "de_DE.UTF-8"), ("LC_MESSAGES", "en_US.UTF-8")]);

        assert_eq!(locale_from_environment(&environment), Locale::English);
    }

    #[test]
    fn lc_all_wins_over_lc_messages() {
        let environment =
            FixedEnvironment::with(&[("LC_MESSAGES", "de_DE.UTF-8"), ("LC_ALL", "en_US.UTF-8")]);

        assert_eq!(locale_from_environment(&environment), Locale::English);
    }

    #[test]
    fn an_empty_variable_counts_as_not_set() {
        let environment = FixedEnvironment::with(&[("LC_ALL", ""), ("LANG", "en_US.UTF-8")]);

        assert_eq!(locale_from_environment(&environment), Locale::English);
    }

    #[test]
    fn the_language_list_wins_over_the_locale_variables() {
        let environment = FixedEnvironment::with(&[("LANGUAGE", "en:de"), ("LANG", "de_DE.UTF-8")]);

        assert_eq!(locale_from_environment(&environment), Locale::English);
    }

    #[test]
    fn the_language_list_skips_unsupported_languages() {
        let environment = FixedEnvironment::with(&[("LANGUAGE", "fr:en:de")]);

        assert_eq!(locale_from_environment(&environment), Locale::English);
    }

    #[test]
    fn falls_back_to_the_reference_language_for_an_unsupported_language() {
        let environment = FixedEnvironment::with(&[("LANG", "fr_FR.UTF-8")]);

        assert_eq!(locale_from_environment(&environment), Locale::REFERENCE);
    }
}
