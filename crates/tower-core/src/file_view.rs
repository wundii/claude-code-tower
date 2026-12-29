//! A file's text or picture for looking at it in Tower. Tower only shows files; it never
//! changes them.

use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::Serialize;
use specta::Type;

use crate::audio_file::is_audio;
use crate::file_system::FileSystem;
use crate::pdf::{self, PDF_LIMIT, PdfFile};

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
    /// A picture, with the other pictures of its folder to leaf through.
    #[serde(rename_all = "camelCase")]
    Image {
        /// The whole path of the file.
        path: String,
        /// The picture as a `data:` URL the UI can draw.
        data: String,
        /// The kind of picture as people name it, like `PNG`.
        format: String,
        /// How large the file is, in bytes.
        bytes: u32,
        /// The whole paths of the pictures in the same folder, this one among them, by name.
        /// At most `SIBLINGS_LIMIT` of them.
        siblings: Vec<String>,
    },
    /// A PDF. Its pages are loaded on their own (`pdf_data`).
    #[serde(rename_all = "camelCase")]
    Pdf {
        /// The whole path of the file.
        path: String,
        /// How large the file is, in bytes. 0 if it is larger than Tower shows.
        bytes: u32,
        /// The file is larger than Tower shows.
        too_large: bool,
        /// The archive standard it says it keeps to, like `PDF/A-3B`. Empty if none.
        standard: String,
        /// The files that lie in it.
        files: Vec<PdfFile>,
    },
    /// A sound. Its bytes are loaded on their own (`audio_file`).
    #[serde(rename_all = "camelCase")]
    Audio {
        /// The whole path of the file.
        path: String,
        /// When it was last written, in seconds since 1970: a new take under the same name
        /// is another view. 0 if unknown.
        changed: u32,
        /// The whole paths of the sounds in the same folder, this one among them, by name.
        /// At most `SIBLINGS_LIMIT` of them.
        siblings: Vec<String>,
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

    if let Some(picture) = picture(file_system, &path) {
        return picture;
    }
    if pdf::is_pdf(&path) || pdf::begins_like_pdf(file_system, &path) {
        return pdf_view(file_system, &path);
    }

    if is_audio(&path) {
        return audio_view(file_system, &path);
    }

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

/// A sound by its name. Whether it can be played, only its player finds out.
fn audio_view(file_system: &dyn FileSystem, path: &Path) -> FileView {
    let shown = path.to_string_lossy().into_owned();
    if is_missing(file_system, &shown) {
        return FileView::Missing;
    }

    let changed = path
        .parent()
        .and_then(|folder| file_system.list_files(folder).ok())
        .and_then(|files| {
            let name = path.file_name()?.to_string_lossy();
            files.into_iter().find(|file| file.name == name)
        })
        .and_then(|file| file.modified.duration_since(UNIX_EPOCH).ok())
        .and_then(|age| u32::try_from(age.as_secs()).ok())
        .unwrap_or(0);

    let mut others = siblings(file_system, path, is_audio);
    if !others.contains(&shown) {
        others.insert(0, shown.clone());
    }

    FileView::Audio {
        path: shown,
        changed,
        siblings: others,
    }
}

/// How many pictures of a folder are offered to leaf through.
pub const SIBLINGS_LIMIT: usize = 500;

/// The file as a picture, if its name says it is one and it can be shown. A picture that is
/// missing or too big is none: it is then told about like any other file.
fn picture(file_system: &dyn FileSystem, path: &Path) -> Option<FileView> {
    let media_type = image_type(path)?;
    let bytes = file_system.read_bytes(path, IMAGE_LIMIT).ok()??;

    Some(FileView::Image {
        path: path.to_string_lossy().into_owned(),
        data: format!("data:{media_type};base64,{}", base64(&bytes)),
        format: format_name(media_type).to_string(),
        bytes: u32::try_from(bytes.len()).unwrap_or(u32::MAX),
        siblings: siblings(file_system, path, is_picture),
    })
}

fn pdf_view(file_system: &dyn FileSystem, path: &Path) -> FileView {
    let shown = path.to_string_lossy().into_owned();

    match file_system.read_bytes(path, PDF_LIMIT) {
        Ok(Some(bytes)) => {
            let facts = pdf::facts(&bytes);
            FileView::Pdf {
                path: shown,
                bytes: u32::try_from(bytes.len()).unwrap_or(u32::MAX),
                too_large: false,
                standard: facts.standard,
                files: facts.files,
            }
        }
        Ok(None) if is_missing(file_system, &shown) => FileView::Missing,
        Ok(None) => FileView::Pdf {
            path: shown,
            bytes: 0,
            too_large: true,
            standard: String::new(),
            files: Vec::new(),
        },
        Err(_) => FileView::NotText,
    }
}

/// What a PDF holds, as base64, for the UI to draw its pages. `None` if it is gone, too large
/// or no PDF.
pub fn pdf_data(file_system: &dyn FileSystem, path: &Path) -> Option<String> {
    let bytes = file_system.read_bytes(path, PDF_LIMIT).ok()??;

    bytes.starts_with(b"%PDF-").then(|| base64(&bytes))
}

/// The files of the same kind in the folder of this one, by name without regard to case.
fn siblings(file_system: &dyn FileSystem, path: &Path, is_kind: fn(&Path) -> bool) -> Vec<String> {
    let Some(folder) = path.parent() else {
        return Vec::new();
    };
    let mut names: Vec<String> = file_system
        .list_files(folder)
        .unwrap_or_default()
        .into_iter()
        .map(|file| file.name)
        .filter(|name| is_kind(Path::new(name)))
        .collect();
    names.sort_by_key(|name| name.to_lowercase());

    names
        .iter()
        .take(SIBLINGS_LIMIT)
        .map(|name| folder.join(name).to_string_lossy().into_owned())
        .collect()
}

/// The kind of picture as people name it.
fn format_name(media_type: &str) -> &'static str {
    match media_type {
        "image/png" => "PNG",
        "image/jpeg" => "JPEG",
        "image/gif" => "GIF",
        "image/webp" => "WebP",
        "image/avif" => "AVIF",
        _ => "SVG",
    }
}

/// The largest picture Tower shows, in bytes.
pub const IMAGE_LIMIT: u64 = 12 * 1024 * 1024;

/// A picture a document shows, as a `data:` URL the UI can draw. The path is as the document
/// writes it: a relative one is taken from the folder the document lies in. `None` if it
/// names no picture on this machine (an address on the net, an unknown kind of file), or if
/// the file is missing, too big or cannot be read.
pub fn image(file_system: &dyn FileSystem, document: Option<&Path>, path: &str) -> Option<String> {
    if path.contains("://") || path.starts_with("data:") {
        return None;
    }

    let path = whole_path(document.and_then(Path::parent), path);
    image_type(&path)?;
    let bytes = file_system.read_bytes(&path, IMAGE_LIMIT).ok()??;

    picture_url(&path, &bytes)
}

/// A picture as a `data:` URL the UI can draw. `None` if the name of its file is none of one.
pub(crate) fn picture_url(path: &Path, bytes: &[u8]) -> Option<String> {
    let media_type = image_type(path)?;

    Some(format!("data:{media_type};base64,{}", base64(bytes)))
}

/// The picture at the whole `path` as a `data:` URL, if it is one that is no text: Git can
/// show a diff of an SVG, not of the others. `None` for any other file, and for a picture
/// that is missing, too big or cannot be read.
pub fn binary_image(file_system: &dyn FileSystem, path: &str) -> Option<String> {
    let whole = Path::new(path);
    if whole.is_relative() || image_type(whole)? == SVG {
        return None;
    }

    image(file_system, None, path)
}

/// There is no file at the whole `path`. A file that is there but cannot be read is not
/// missing.
pub fn is_missing(file_system: &dyn FileSystem, path: &str) -> bool {
    matches!(
        file_system.read_start(Path::new(path), 0),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound
    )
}

/// Whether the file's name says it is a picture Tower shows.
pub(crate) fn is_picture(path: &Path) -> bool {
    image_type(path).is_some()
}

/// Whether the file's name says it is an SVG, the one kind of picture that is text.
pub(crate) fn is_svg(path: &Path) -> bool {
    image_type(path) == Some(SVG)
}

/// The text of an SVG as a `data:` URL the UI can draw.
pub(crate) fn svg_url(text: &str) -> String {
    format!("data:{SVG};base64,{}", base64(text.as_bytes()))
}

const SVG: &str = "image/svg+xml";

/// The kind of picture by the file's name, or `None` if it is none Tower shows.
fn image_type(path: &Path) -> Option<&'static str> {
    let extension = path.extension()?.to_string_lossy().to_lowercase();

    match extension.as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "avif" => Some("image/avif"),
        "svg" => Some(SVG),
        _ => None,
    }
}

/// The bytes as base64, with padding.
pub(crate) fn base64(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    let mut text = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let first = chunk[0];
        let second = chunk.get(1).copied().unwrap_or(0);
        let third = chunk.get(2).copied().unwrap_or(0);
        let indexes = [
            first >> 2,
            (first & 0b11) << 4 | second >> 4,
            (second & 0b1111) << 2 | third >> 6,
            third & 0b11_1111,
        ];

        for (position, index) in indexes.into_iter().enumerate() {
            // A chunk of one byte fills two characters, one of two bytes three.
            if position <= chunk.len() {
                text.push(char::from(ALPHABET[usize::from(index)]));
            } else {
                text.push('=');
            }
        }
    }

    text
}

/// The path as it starts at the root: a relative one is taken from `base`.
pub fn whole_path(base: Option<&Path>, path: &str) -> PathBuf {
    match base {
        Some(base) if Path::new(path).is_relative() => base.join(path),
        _ => PathBuf::from(path),
    }
}

/// The language by the file's name, in the names code blocks use. Empty if unknown.
pub(crate) fn language(path: &Path) -> &'static str {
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
    fn shows_a_sound_with_the_other_sounds_of_its_folder() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/sounds/Alarm.mp3", "x");
        files.add_file("/work/sounds/notes.txt", "x");
        files.add_file("/work/sounds/bell.wav", "x");

        let there = view(&files, None, "/work/sounds/bell.wav");
        let gone = view(&files, None, "/work/sounds/gone.wav");

        assert!(
            matches!(&there, FileView::Audio { path, siblings, .. }
                if path == "/work/sounds/bell.wav"
                    && *siblings == ["/work/sounds/Alarm.mp3", "/work/sounds/bell.wav"]),
            "{there:?}"
        );
        assert_eq!(gone, FileView::Missing);
    }

    #[test]
    fn shows_a_picture_with_the_other_pictures_of_its_folder() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/shots/b.png", "abc");
        files.add_file("/work/shots/A.jpg", "x");
        files.add_file("/work/shots/notes.txt", "x");
        files.add_file("/work/other/c.png", "x");

        let view = view(&files, None, "/work/shots/b.png");

        assert_eq!(
            view,
            FileView::Image {
                path: "/work/shots/b.png".to_string(),
                data: "data:image/png;base64,YWJj".to_string(),
                format: "PNG".to_string(),
                bytes: 3,
                siblings: vec![
                    "/work/shots/A.jpg".to_string(),
                    "/work/shots/b.png".to_string()
                ],
            }
        );
    }

    #[test]
    fn a_picture_that_is_not_there_is_missing() {
        let files = MemoryFileSystem::new();

        assert_eq!(view(&files, None, "/work/shots/b.png"), FileView::Missing);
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

    #[test]
    fn a_picture_beside_the_document_becomes_a_data_url() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/tower/assets/readme/session.png", "Man");

        let image = image(
            &files,
            Some(Path::new("/work/tower/README.md")),
            "assets/readme/session.png",
        );

        assert_eq!(image, Some("data:image/png;base64,TWFu".to_string()));
    }

    #[test]
    fn a_whole_path_of_a_picture_ignores_the_document() {
        let files = MemoryFileSystem::new();
        files.add_file("/pictures/logo.SVG", "<svg/>");

        let image = image(
            &files,
            Some(Path::new("/work/README.md")),
            "/pictures/logo.SVG",
        );

        assert_eq!(
            image,
            Some("data:image/svg+xml;base64,PHN2Zy8+".to_string())
        );
    }

    #[test]
    fn a_picture_on_the_net_is_not_loaded() {
        let files = MemoryFileSystem::new();

        for address in [
            "https://example.com/badge.svg",
            "http://example.com/a.png",
            "data:image/png;base64,TWFu",
        ] {
            assert_eq!(
                image(&files, Some(Path::new("/work/README.md")), address),
                None
            );
        }
    }

    #[test]
    fn a_file_that_is_no_picture_is_not_loaded() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/secret.txt", "secret");
        files.add_file("/work/no-extension", "secret");

        for path in ["secret.txt", "no-extension"] {
            assert_eq!(
                image(&files, Some(Path::new("/work/README.md")), path),
                None
            );
        }
    }

    #[test]
    fn a_missing_picture_is_not_loaded() {
        let files = MemoryFileSystem::new();

        assert_eq!(
            image(&files, Some(Path::new("/work/README.md")), "gone.png"),
            None
        );
    }

    #[test]
    fn base64_pads_what_does_not_fill_three_bytes() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"M"), "TQ==");
        assert_eq!(base64(b"Ma"), "TWE=");
        assert_eq!(base64(b"Man"), "TWFu");
        assert_eq!(base64(&[0xfb, 0xff, 0xfe]), "+//+");
    }
}
