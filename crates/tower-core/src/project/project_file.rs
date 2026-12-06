//! The format of Tower's file with the projects:
//!
//! ```toml
//! [[projects]]
//! path = "/home/me/work/tower"
//! ```

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

#[derive(Debug, Default, Serialize, Deserialize)]
struct ProjectFile {
    #[serde(default)]
    projects: Vec<Entry>,
}

#[derive(Debug, Serialize, Deserialize)]
struct Entry {
    path: PathBuf,
}

/// The folders of the projects in the file, in its order.
pub fn parse(text: &str) -> Result<Vec<PathBuf>, toml::de::Error> {
    let file: ProjectFile = toml::from_str(text)?;

    Ok(file.projects.into_iter().map(|entry| entry.path).collect())
}

/// The file's text for these folders.
pub fn render(folders: &[PathBuf]) -> Result<String, toml::ser::Error> {
    let projects = folders
        .iter()
        .map(|folder| Entry {
            path: folder.clone(),
        })
        .collect();

    toml::to_string(&ProjectFile { projects })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_back_what_it_rendered() {
        let folders = vec![
            PathBuf::from("/work/a"),
            PathBuf::from("/work/with space/ü"),
        ];

        let text = render(&folders).unwrap();

        assert_eq!(parse(&text).unwrap(), folders);
    }

    #[test]
    fn renders_one_table_per_project() {
        let text = render(&[PathBuf::from("/work/a")]).unwrap();

        assert_eq!(text, "[[projects]]\npath = \"/work/a\"\n");
    }

    #[test]
    fn an_empty_file_has_no_projects() {
        assert_eq!(parse("").unwrap(), Vec::<PathBuf>::new());
    }

    #[test]
    fn rejects_a_file_of_another_shape() {
        assert!(parse("projects = 3").is_err());
        assert!(parse("[[projects]]\nname = \"a\"").is_err());
    }
}
