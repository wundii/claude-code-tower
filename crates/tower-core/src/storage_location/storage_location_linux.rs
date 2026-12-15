//! Linux: the XDG Base Directory rules.

use std::path::PathBuf;

use crate::environment::Environment;

/// Tower's folder for settings and state: `$XDG_CONFIG_HOME/tower`, or `~/.config/tower` if
/// that variable is not set. `None` if the environment names neither.
pub fn config_folder(environment: &dyn Environment) -> Option<PathBuf> {
    let base = absolute(environment.variable("XDG_CONFIG_HOME"))
        .or_else(|| absolute(environment.variable("HOME")).map(|home| home.join(".config")))?;

    Some(base.join("tower"))
}

/// Tower's folder for large files it loaded: `$XDG_DATA_HOME/tower`, or `~/.local/share/tower`
/// if that variable is not set. `None` if the environment names neither.
pub fn data_folder(environment: &dyn Environment) -> Option<PathBuf> {
    let base = absolute(environment.variable("XDG_DATA_HOME"))
        .or_else(|| absolute(environment.variable("HOME")).map(|home| home.join(".local/share")))?;

    Some(base.join("tower"))
}

/// The XDG rules say to ignore a path that is not absolute.
fn absolute(value: Option<String>) -> Option<PathBuf> {
    value.map(PathBuf::from).filter(|path| path.is_absolute())
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Variables(&'static [(&'static str, &'static str)]);

    impl Environment for Variables {
        fn variable(&self, name: &str) -> Option<String> {
            let (_, value) = self.0.iter().find(|(known, _)| *known == name)?;
            Some((*value).to_string())
        }
    }

    #[test]
    fn uses_the_xdg_folder_if_it_is_set() {
        let environment = Variables(&[("XDG_CONFIG_HOME", "/xdg"), ("HOME", "/home/me")]);

        assert_eq!(
            config_folder(&environment),
            Some(PathBuf::from("/xdg/tower"))
        );
    }

    #[test]
    fn falls_back_to_the_home_folder() {
        let environment = Variables(&[("HOME", "/home/me")]);

        assert_eq!(
            config_folder(&environment),
            Some(PathBuf::from("/home/me/.config/tower"))
        );
    }

    #[test]
    fn ignores_an_xdg_folder_that_is_not_absolute() {
        let environment = Variables(&[("XDG_CONFIG_HOME", "relative"), ("HOME", "/home/me")]);

        assert_eq!(
            config_folder(&environment),
            Some(PathBuf::from("/home/me/.config/tower"))
        );
    }

    #[test]
    fn large_files_have_a_folder_of_their_own() {
        let by_xdg = Variables(&[("XDG_DATA_HOME", "/data"), ("HOME", "/home/me")]);
        let by_home = Variables(&[("HOME", "/home/me")]);

        assert_eq!(data_folder(&by_xdg), Some(PathBuf::from("/data/tower")));
        assert_eq!(
            data_folder(&by_home),
            Some(PathBuf::from("/home/me/.local/share/tower"))
        );
    }

    #[test]
    fn is_none_if_the_environment_names_no_folder() {
        assert_eq!(config_folder(&Variables(&[])), None);
    }
}
