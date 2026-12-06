//! Where Claude Code keeps its own files.

use std::path::PathBuf;

use crate::environment::Environment;

/// Claude Code's folder: `$CLAUDE_CONFIG_DIR`, or `~/.claude` if that variable is not set.
/// `None` if the environment names neither.
pub fn claude_folder(environment: &dyn Environment) -> Option<PathBuf> {
    if let Some(folder) = environment
        .variable("CLAUDE_CONFIG_DIR")
        .filter(|value| !value.is_empty())
    {
        return Some(PathBuf::from(folder));
    }

    let home = environment
        .variable("HOME")
        .filter(|value| !value.is_empty())?;
    Some(PathBuf::from(home).join(".claude"))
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
    fn is_in_the_home_folder_by_default() {
        let environment = Variables(&[("HOME", "/home/me")]);

        assert_eq!(
            claude_folder(&environment),
            Some(PathBuf::from("/home/me/.claude"))
        );
    }

    #[test]
    fn follows_claude_codes_own_variable() {
        let environment = Variables(&[("HOME", "/home/me"), ("CLAUDE_CONFIG_DIR", "/elsewhere")]);

        assert_eq!(
            claude_folder(&environment),
            Some(PathBuf::from("/elsewhere"))
        );
    }

    #[test]
    fn is_none_if_the_environment_names_no_folder() {
        assert_eq!(claude_folder(&Variables(&[])), None);
    }
}
