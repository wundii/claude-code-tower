//! A file's text for looking at it in Tower. Tower only shows files; it never changes them.

use std::path::{Path, PathBuf};

use serde::Serialize;
use specta::Type;

use crate::file_system::FileSystem;

/// How many characters of a file Tower shows at most.
pub const TEXT_LIMIT: usize = 400_000;

/// What there is to see of a file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum FileView {
    #[serde(rename_all = "camelCase")]
    Text {
        /// The whole path of the file.
        path: String,
        /// The language of the code, guessed from the file's name. Empty if unknown.
        language: String,
        text: String,
        /// The file was longer than Tower shows; its end is missing.
        shortened: bool,
    },
    /// There is no such file (any more).
    Missing,
    /// The file is no text, or it cannot be read.
    NotText,
}

/// Reads a file for looking at it. A path that does not start at the root is taken from
/// `base`, as tools name files relative to the folder they work in.
pub fn view(file_system: &dyn FileSystem, base: Option<&Path>, path: &str) -> FileView {
    let path = whole_path(base, path);

    match file_system.read_text(&path) {
        Ok(Some(text)) => {
            let shortened = text.chars().nth(TEXT_LIMIT).is_some();

            FileView::Text {
                language: language(&path).to_string(),
                path: path.to_string_lossy().into_owned(),
                text: text.chars().take(TEXT_LIMIT).collect(),
                shortened,
            }
        }
        Ok(None) => FileView::Missing,
        Err(_) => FileView::NotText,
    }
}

/// The path as it starts at the root: a relative one is taken from `base`.
pub fn whole_path(base: Option<&Path>, path: &str) -> PathBuf {
    match base {
        Some(base) if Path::new(path).is_relative() => base.join(path),
        _ => PathBuf::from(path),
    }
}

/// The language by the file's name, in the names code blocks use. Empty if unknown.
fn language(path: &Path) -> &'static str {
    let name = path
        .file_name()
        .map_or_else(String::new, |name| name.to_string_lossy().to_lowercase());
    let extension = name.rsplit_once('.').map_or("", |(_, extension)| extension);

    match (name.as_str(), extension) {
        ("makefile", _) | (_, "mk") => "makefile",
        ("dockerfile", _) => "dockerfile",
        (_, "rs") => "rust",
        (_, "ts" | "tsx" | "mts") => "typescript",
        (_, "js" | "jsx" | "mjs" | "cjs") => "javascript",
        (_, "json" | "jsonl") => "json",
        (_, "toml" | "ini" | "conf" | "desktop" | "env") => "ini",
        (_, "yml" | "yaml") => "yaml",
        (_, "html" | "htm" | "xml" | "svg" | "svelte" | "vue" | "twig") => "xml",
        (_, "css" | "scss") => "css",
        (_, "php") => "php",
        (_, "py") => "python",
        (_, "go") => "go",
        (_, "java") => "java",
        (_, "sql") => "sql",
        (_, "sh" | "bash" | "zsh") => "bash",
        (_, "diff" | "patch") => "diff",
        (_, "md" | "markdown") => "markdown",
        _ => "",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    fn text_of(view: FileView) -> (String, String, String, bool) {
        match view {
            FileView::Text {
                path,
                language,
                text,
                shortened,
            } => (path, language, text, shortened),
            other => panic!("expected text, got {other:?}"),
        }
    }

    #[test]
    fn shows_the_text_of_a_file_with_its_language() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/tower/src/main.rs", "fn main() {}\n");

        let view = view(&files, None, "/work/tower/src/main.rs");

        assert_eq!(
            text_of(view),
            (
                "/work/tower/src/main.rs".to_string(),
                "rust".to_string(),
                "fn main() {}\n".to_string(),
                false
            )
        );
    }

    #[test]
    fn takes_a_relative_path_from_the_base_folder() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/tower/Makefile", "dev:\n");

        let (path, language, ..) =
            text_of(view(&files, Some(Path::new("/work/tower")), "Makefile"));

        assert_eq!(path, "/work/tower/Makefile");
        assert_eq!(language, "makefile");
    }

    #[test]
    fn a_whole_path_ignores_the_base_folder() {
        let files = MemoryFileSystem::new();
        files.add_file("/etc/hosts", "localhost\n");

        let (path, language, ..) = text_of(view(&files, Some(Path::new("/work")), "/etc/hosts"));

        assert_eq!(path, "/etc/hosts");
        assert_eq!(language, "");
    }

    #[test]
    fn a_file_that_is_gone_is_missing() {
        let files = MemoryFileSystem::new();

        assert_eq!(view(&files, None, "/work/gone.txt"), FileView::Missing);
    }

    #[test]
    fn a_long_file_ends_at_the_limit() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/long.txt", &"ä".repeat(TEXT_LIMIT + 5));

        let (_, _, text, shortened) = text_of(view(&files, None, "/work/long.txt"));

        assert_eq!(text.chars().count(), TEXT_LIMIT);
        assert!(shortened);
    }
}
