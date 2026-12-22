//! The documents the text of an answer names that Tower can open from there (spec 0042): a
//! page for the browser, a PDF and a Markdown file for the viewers. Only what is there as a
//! file counts.

use std::path::{Path, PathBuf};

use serde::Serialize;
use specta::Type;

use crate::file_system::FileSystem;

/// What kind of document a file is, by the ending of its name.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum DocumentKind {
    /// An `.htm` or `.html` file: opens in the browser.
    Page,
    /// A `.pdf` file: opens in the viewer for PDFs.
    Pdf,
    /// An `.md` file: opens in the viewer for files, read as a document.
    Markdown,
}

/// A document a text names, found as a file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TextDocument {
    /// The name as it stands in the text.
    pub name: String,
    /// Where the file is, in full from the root.
    pub path: String,
    pub kind: DocumentKind,
}

/// Where the names lead and which of them are there.
pub struct Places<'a> {
    pub file_system: &'a dyn FileSystem,
    /// The folder a name without a root is looked for in.
    pub folder: Option<&'a Path>,
    /// The user's home folder, for `~/`.
    pub home: Option<&'a Path>,
}

/// The kind of document a file of this name is. `None` for every other file.
pub fn kind_of(name: &str) -> Option<DocumentKind> {
    let extension = Path::new(name).extension()?.to_str()?.to_ascii_lowercase();

    match extension.as_str() {
        "htm" | "html" => Some(DocumentKind::Page),
        "pdf" => Some(DocumentKind::Pdf),
        "md" => Some(DocumentKind::Markdown),
        _ => None,
    }
}

/// Those of the names that are a document and a file, in the order of the names.
pub fn find(places: &Places, names: &[String]) -> Vec<TextDocument> {
    names
        .iter()
        .filter_map(|name| {
            let kind = kind_of(name)?;
            let path = path_of(places, name)?;
            // Reading a byte tells a file from a folder and from nothing.
            places.file_system.read_start_bytes(&path, 1).ok()?;

            Some(TextDocument {
                name: name.clone(),
                path: path.to_string_lossy().into_owned(),
                kind,
            })
        })
        .collect()
}

/// Where a name leads: as it stands if it starts at the root, into the home for `~/`, else
/// into the folder. `None` for a name that leads nowhere or holds control characters.
fn path_of(places: &Places, name: &str) -> Option<PathBuf> {
    if name.chars().any(char::is_control) {
        return None;
    }
    if name.starts_with('/') {
        return Some(PathBuf::from(name));
    }
    if let Some(below_home) = name.strip_prefix("~/") {
        return Some(places.home?.join(below_home));
    }

    Some(places.folder?.join(name))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    fn found(folder: Option<&str>, names: &[&str]) -> Vec<(String, String, DocumentKind)> {
        let file_system = MemoryFileSystem::new();
        for file in [
            "/work/tower/docs/entwurf.html",
            "/work/tower/tmp/rechnung.PDF",
            "/home/me/berichte/alt.htm",
            "/work/tower/README.md",
            "/work/tower/Cargo.toml",
        ] {
            file_system.write_text(Path::new(file), "x").unwrap();
        }
        file_system.add_folder("/work/tower/ordner.pdf");
        let places = Places {
            file_system: &file_system,
            folder: folder.map(Path::new),
            home: Some(Path::new("/home/me")),
        };
        let names: Vec<String> = names.iter().map(ToString::to_string).collect();

        find(&places, &names)
            .into_iter()
            .map(|document| (document.name, document.path, document.kind))
            .collect()
    }

    fn one(name: &str, path: &str, kind: DocumentKind) -> (String, String, DocumentKind) {
        (name.to_string(), path.to_string(), kind)
    }

    #[test]
    fn a_name_without_a_root_is_looked_for_in_the_folder() {
        assert_eq!(
            found(
                Some("/work/tower"),
                &["docs/entwurf.html", "tmp/rechnung.PDF"]
            ),
            vec![
                one(
                    "docs/entwurf.html",
                    "/work/tower/docs/entwurf.html",
                    DocumentKind::Page
                ),
                one(
                    "tmp/rechnung.PDF",
                    "/work/tower/tmp/rechnung.PDF",
                    DocumentKind::Pdf
                ),
            ]
        );
        assert_eq!(found(None, &["docs/entwurf.html"]), vec![]);
    }

    #[test]
    fn a_full_path_and_one_below_the_home_are_found_without_a_folder() {
        assert_eq!(
            found(
                None,
                &["/work/tower/docs/entwurf.html", "~/berichte/alt.htm"]
            ),
            vec![
                one(
                    "/work/tower/docs/entwurf.html",
                    "/work/tower/docs/entwurf.html",
                    DocumentKind::Page
                ),
                one(
                    "~/berichte/alt.htm",
                    "/home/me/berichte/alt.htm",
                    DocumentKind::Page
                ),
            ]
        );
    }

    #[test]
    fn a_markdown_file_is_found_like_a_page() {
        assert_eq!(
            found(Some("/work/tower"), &["README.md"]),
            vec![one(
                "README.md",
                "/work/tower/README.md",
                DocumentKind::Markdown
            )]
        );
    }

    #[test]
    fn what_is_not_there_or_no_document_is_left_out() {
        assert_eq!(
            found(
                Some("/work/tower"),
                &[
                    "docs/fehlt.html",
                    "Cargo.toml",
                    "ordner.pdf",
                    "docs/entwurf.html\n",
                    "html",
                ]
            ),
            vec![]
        );
    }

    #[test]
    fn the_kind_is_told_by_the_ending_in_any_case() {
        assert_eq!(kind_of("a.HTML"), Some(DocumentKind::Page));
        assert_eq!(kind_of("a.htm"), Some(DocumentKind::Page));
        assert_eq!(kind_of("a.Pdf"), Some(DocumentKind::Pdf));
        assert_eq!(kind_of("docs/README.MD"), Some(DocumentKind::Markdown));
        assert_eq!(kind_of("a.html.txt"), None);
        assert_eq!(kind_of("a.markdown"), None);
        assert_eq!(kind_of("pdf"), None);
    }
}
