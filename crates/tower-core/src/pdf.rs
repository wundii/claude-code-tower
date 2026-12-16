//! PDFs for looking at them in Tower, and the files that lie in them (spec 0026). The UI
//! draws the pages; what is embedded is read and written here only, so no bytes from the UI
//! get onto the disk.

use std::fs;
use std::io::{self, Write};
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::{Path, PathBuf};

use lopdf::{Dictionary, Document, Object, Stream};
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::file_system::FileSystem;

/// How large a PDF is at most that Tower shows.
pub const PDF_LIMIT: u64 = 50 * 1024 * 1024;

/// How large a single embedded file is at most. A small PDF can unfold into a huge one.
const FILE_LIMIT: usize = 100 * 1024 * 1024;

/// How many embedded files Tower lists at most.
const FILES_LIMIT: usize = 500;

/// How deep the directory of embedded files may nest. A damaged one can run in circles.
const DEPTH_LIMIT: usize = 16;

/// Endings of files that run when they are opened. Such a file can only be saved.
const PROGRAMS: [&str; 19] = [
    "appimage", "bash", "bat", "cmd", "com", "deb", "desktop", "exe", "jar", "js", "msi", "pl",
    "ps1", "py", "rpm", "run", "sh", "vbs", "zsh",
];

/// A file that lies in a PDF, as the list beside the pages shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PdfFile {
    /// Its name without any folder, different from that of every other file in the PDF.
    pub name: String,
    /// How large it is, in bytes.
    pub bytes: u32,
    /// Its kind as the PDF names it, like `text/xml`. Empty if it does not say.
    pub media_type: String,
    /// Opening it would start it, so it can only be saved.
    pub program: bool,
}

/// What Tower knows about a PDF besides its pages.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PdfFacts {
    /// The archive standard the PDF says it keeps to, like `PDF/A-3B`. Empty if none.
    pub standard: String,
    pub files: Vec<PdfFile>,
}

/// Why an embedded file could not be taken out of a PDF.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PdfError {
    /// The PDF is gone, cannot be read, or no longer holds the file.
    NotThere,
    /// The file would be started instead of shown.
    Program,
    /// It could not be written.
    NotWritten,
    /// The desktop has no program for it.
    NotOpened,
}

/// What to do with files that are already in the folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Existing {
    /// Write nothing and name them.
    Ask,
    Overwrite,
    Skip,
}

/// Whether the file's name says it is a PDF.
pub(crate) fn is_pdf(path: &Path) -> bool {
    ending(path).as_deref() == Some("pdf")
}

/// Whether the file begins like a PDF, whatever its name says.
pub(crate) fn begins_like_pdf(file_system: &dyn FileSystem, path: &Path) -> bool {
    file_system
        .read_start(path, 5)
        .is_ok_and(|start| start == "%PDF-")
}

/// What there is to know about the PDF besides its pages. A damaged or locked one says
/// nothing; whether its pages can be shown is for the UI to find out.
pub fn facts(bytes: &[u8]) -> PdfFacts {
    let Some(document) = open(bytes) else {
        return PdfFacts::default();
    };

    PdfFacts {
        standard: standard(&document).unwrap_or_default(),
        files: embedded(&document)
            .into_iter()
            .map(|file| file.about)
            .collect(),
    }
}

/// Takes one embedded file out of the PDF. It is named by its place in [`PdfFacts::files`]
/// and by its name: if the PDF was written anew in the meantime, no other file is taken.
fn take(
    file_system: &dyn FileSystem,
    pdf: &Path,
    index: usize,
    name: &str,
) -> Result<(PdfFile, Vec<u8>), PdfError> {
    all(file_system, pdf)?
        .into_iter()
        .nth(index)
        .filter(|(about, _)| about.name == name)
        .ok_or(PdfError::NotThere)
}

/// Every embedded file of the PDF with what it holds.
fn all(file_system: &dyn FileSystem, pdf: &Path) -> Result<Vec<(PdfFile, Vec<u8>)>, PdfError> {
    let bytes = file_system
        .read_bytes(pdf, PDF_LIMIT)
        .ok()
        .flatten()
        .ok_or(PdfError::NotThere)?;
    let document = open(&bytes).ok_or(PdfError::NotThere)?;

    Ok(embedded(&document)
        .into_iter()
        .map(|file| (file.about, file.held))
        .collect())
}

/// Puts an embedded file into a folder of its own below `folder`, for looking at it or
/// opening it, and says where. Only the user can read it, and nobody can run it.
///
/// # Errors
///
/// Fails if the PDF does not hold the file or it cannot be written.
pub fn unpack(
    file_system: &dyn FileSystem,
    pdf: &Path,
    index: usize,
    name: &str,
    folder: &Path,
) -> Result<(PdfFile, PathBuf), PdfError> {
    let (about, held) = take(file_system, pdf, index, name)?;

    let place = own_folder(folder).map_err(|_| PdfError::NotWritten)?;
    let target = place.join(&about.name);
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&target)
        .and_then(|mut file| file.write_all(&held))
        .map_err(|_| PdfError::NotWritten)?;

    Ok((about, target))
}

/// A new folder below `folder` that only the user can look into.
fn own_folder(folder: &Path) -> io::Result<PathBuf> {
    let mut builder = fs::DirBuilder::new();
    builder.mode(0o700);
    builder.recursive(true).create(folder)?;
    builder.recursive(false);

    for number in 1..=u32::MAX {
        let place = folder.join(number.to_string());
        match builder.create(&place) {
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
            made => return made.map(|()| place),
        }
    }
    Err(io::ErrorKind::AlreadyExists.into())
}

/// Writes one embedded file to where the user wants it. What is there is replaced: the
/// dialog of the system asked about that.
///
/// # Errors
///
/// Fails if the PDF does not hold the file or it cannot be written.
pub fn save(
    file_system: &dyn FileSystem,
    pdf: &Path,
    index: usize,
    name: &str,
    target: &Path,
) -> Result<(), PdfError> {
    let (_, held) = take(file_system, pdf, index, name)?;

    fs::write(target, held).map_err(|_| PdfError::NotWritten)
}

/// Writes every embedded file into the folder. With [`Existing::Ask`] nothing is written if
/// one of the names is taken there; these names are the answer. Otherwise it is empty.
///
/// # Errors
///
/// Fails if the PDF cannot be read or a file cannot be written.
pub fn save_all(
    file_system: &dyn FileSystem,
    pdf: &Path,
    folder: &Path,
    existing: Existing,
) -> Result<Vec<String>, PdfError> {
    let files = all(file_system, pdf)?;
    let taken = |about: &PdfFile| folder.join(&about.name).symlink_metadata().is_ok();

    if existing == Existing::Ask {
        let names: Vec<String> = files
            .iter()
            .filter(|(about, _)| taken(about))
            .map(|(about, _)| about.name.clone())
            .collect();
        if !names.is_empty() {
            return Ok(names);
        }
    }

    for (about, held) in &files {
        if existing == Existing::Skip && taken(about) {
            continue;
        }
        fs::write(folder.join(&about.name), held).map_err(|_| PdfError::NotWritten)?;
    }
    Ok(Vec::new())
}

/// The PDF, if it can be read. One that is locked with a password cannot.
fn open(bytes: &[u8]) -> Option<Document> {
    let document = Document::load_mem(bytes).ok()?;

    (!document.is_encrypted() || document.was_encrypted()).then_some(document)
}

struct Embedded {
    about: PdfFile,
    held: Vec<u8>,
}

/// The files in the directory of the document, then those pinned to its pages.
fn embedded(document: &Document) -> Vec<Embedded> {
    let mut found: Vec<&Dictionary> = Vec::new();

    if let Some(names) = document
        .catalog()
        .ok()
        .and_then(|catalog| dictionary(document, catalog, b"Names"))
        .and_then(|names| dictionary(document, names, b"EmbeddedFiles"))
    {
        directory(document, names, 0, &mut found);
    }
    for page in document.get_pages().into_values() {
        let notes = document
            .get_dictionary(page)
            .and_then(|page| page.get_deref(b"Annots", document))
            .and_then(Object::as_array);
        for note in notes.into_iter().flatten().take(FILES_LIMIT) {
            let note = resolved(document, note).and_then(|note| note.as_dict().ok());
            if let Some(note) = note
                && note
                    .get(b"Subtype")
                    .and_then(Object::as_name)
                    .is_ok_and(|kind| kind == b"FileAttachment")
                && let Some(file) = dictionary(document, note, b"FS")
            {
                found.push(file);
            }
        }
    }

    let mut files: Vec<Embedded> = Vec::new();
    let mut together = 0;
    for file in found.into_iter().take(FILES_LIMIT) {
        let Some(mut file) = read(document, file) else {
            continue;
        };
        together += file.held.len();
        if together > FILE_LIMIT {
            break;
        }
        let name = unused(&file.about.name, &files);
        file.about.name = name;
        files.push(file);
    }
    files
}

/// Collects the files of a branch of the directory.
fn directory<'a>(
    document: &'a Document,
    branch: &'a Dictionary,
    depth: usize,
    found: &mut Vec<&'a Dictionary>,
) {
    if depth > DEPTH_LIMIT || found.len() > FILES_LIMIT {
        return;
    }

    let list = |key: &[u8]| {
        branch
            .get_deref(key, document)
            .and_then(Object::as_array)
            .map_or_default(Vec::as_slice)
    };
    // Names and files take turns.
    for file in list(b"Names").iter().skip(1).step_by(2) {
        if let Some(file) = resolved(document, file).and_then(|file| file.as_dict().ok()) {
            found.push(file);
        }
    }
    for kid in list(b"Kids") {
        if let Some(kid) = resolved(document, kid).and_then(|kid| kid.as_dict().ok()) {
            directory(document, kid, depth + 1, found);
        }
    }
}

/// A file as its entry describes it. `None` if the entry holds no file.
fn read(document: &Document, entry: &Dictionary) -> Option<Embedded> {
    let holders = dictionary(document, entry, b"EF")?;
    let stream = [b"UF".as_slice(), b"F"]
        .into_iter()
        .find_map(|key| holders.get_deref(key, document).ok()?.as_stream().ok())?;
    let held = unpacked(stream)?;

    let text = |key: &[u8]| {
        entry
            .get_deref(key, document)
            .ok()
            .and_then(|text| lopdf::decode_text_string(text).ok())
            .map_or_default(|text| text.trim().to_string())
    };
    let name = [text(b"UF"), text(b"F")]
        .iter()
        .map(|name| plain_name(name))
        .find(|name| !name.is_empty())
        .unwrap_or_else(|| "file".to_string());
    let media_type = stream
        .dict
        .get_deref(b"Subtype", document)
        .and_then(Object::as_name)
        .map_or_default(|word| String::from_utf8_lossy(word).into_owned());

    Some(Embedded {
        about: PdfFile {
            bytes: u32::try_from(held.len()).unwrap_or(u32::MAX),
            media_type,
            program: is_program(&name, &held),
            name,
        },
        held,
    })
}

fn unpacked(stream: &Stream) -> Option<Vec<u8>> {
    stream.get_plain_content_with_limit(FILE_LIMIT).ok()
}

/// The last part of the name, without what could lead out of a folder or hide it.
fn plain_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let mut plain = String::new();
    for character in last.chars().filter(|character| !character.is_control()) {
        // Most file systems take names of at most 255 bytes; a number may still come to it.
        if plain.len() + character.len_utf8() > 200 {
            break;
        }
        plain.push(character);
    }

    plain.trim().trim_start_matches('.').to_string()
}

/// The name, with a number before its ending if another file already has it.
fn unused(name: &str, files: &[Embedded]) -> String {
    let taken = |name: &str| {
        files
            .iter()
            .any(|file| file.about.name.eq_ignore_ascii_case(name))
    };
    if !taken(name) {
        return name.to_string();
    }

    let (stem, ending) = name
        .rfind('.')
        .map_or((name, ""), |dot| (&name[..dot], &name[dot..]));
    (2..=FILES_LIMIT + 2)
        .map(|number| format!("{stem} ({number}){ending}"))
        .find(|name| !taken(name))
        .unwrap_or_default()
}

fn is_program(name: &str, held: &[u8]) -> bool {
    ending(Path::new(name)).is_some_and(|ending| PROGRAMS.contains(&ending.as_str()))
        || held.starts_with(b"#!")
        || held.starts_with(b"\x7fELF")
        || held.starts_with(b"MZ")
}

fn ending(path: &Path) -> Option<String> {
    path.extension()
        .and_then(|ending| ending.to_str())
        .map(str::to_ascii_lowercase)
}

/// The archive standard the PDF names in its metadata, like `PDF/A-3B`.
fn standard(document: &Document) -> Option<String> {
    let metadata = document
        .catalog()
        .ok()?
        .get_deref(b"Metadata", document)
        .ok()?
        .as_stream()
        .ok()?;
    let held = unpacked(metadata)?;
    let text = String::from_utf8_lossy(&held);
    let part = said(&text, "pdfaid:part")?;
    let level = said(&text, "pdfaid:conformance").unwrap_or_default();

    Some(format!("PDF/A-{part}{level}"))
}

/// What the metadata says under this name, as an element or an attribute. Only a short word.
fn said(text: &str, name: &str) -> Option<String> {
    let rest = &text[text.find(name)? + name.len()..];
    let word: String = rest
        .trim_start_matches(['>', '=', '"', '\'', ' '])
        .chars()
        .take_while(char::is_ascii_alphanumeric)
        .take(4)
        .collect();

    (!word.is_empty()).then_some(word)
}

fn resolved<'a>(document: &'a Document, object: &'a Object) -> Option<&'a Object> {
    document.dereference(object).ok().map(|(_, object)| object)
}

fn dictionary<'a>(
    document: &'a Document,
    from: &'a Dictionary,
    key: &[u8],
) -> Option<&'a Dictionary> {
    from.get_deref(key, document).ok()?.as_dict().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::LocalFileSystem;

    const EXAMPLE: &[u8] = include_bytes!("../../../ui/src/lib/bridge/example.pdf");

    /// A folder for one test, gone afterwards, with the example in it.
    struct Place(PathBuf);

    impl Place {
        fn new(name: &str) -> Place {
            let folder =
                std::env::temp_dir().join(format!("tower-pdf-{name}-{}", std::process::id()));
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join("example.pdf"), EXAMPLE).unwrap();
            Place(folder)
        }

        fn pdf(&self) -> PathBuf {
            self.0.join("example.pdf")
        }
    }

    impl Drop for Place {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_pdf_names_its_standard_and_the_files_in_it() {
        let facts = facts(EXAMPLE);

        assert_eq!(facts.standard, "PDF/A-3B");
        let names: Vec<_> = facts.files.iter().map(|file| file.name.as_str()).collect();
        assert_eq!(
            names,
            ["factur-x.xml", "pruefen.sh", "leistungsnachweis.pdf"]
        );
        let invoice = &facts.files[0];
        assert_eq!(invoice.media_type, "text/xml");
        assert!(invoice.bytes > 500);
        assert!(facts.files[1].program);
    }

    #[test]
    fn what_is_no_pdf_says_nothing() {
        assert_eq!(facts(b"%PDF-1.7 and then nothing"), PdfFacts::default());
        assert_eq!(facts(&EXAMPLE[..EXAMPLE.len() / 2]).files, []);
    }

    #[test]
    fn an_embedded_file_is_unpacked_for_the_user_alone() {
        use std::os::unix::fs::PermissionsExt;
        let place = Place::new("unpack");
        let folder = place.0.join("unpacked");

        let unpacked = || {
            let (_, file) =
                unpack(&LocalFileSystem, &place.pdf(), 0, "factur-x.xml", &folder).unwrap();
            file
        };
        let (first, again) = (unpacked(), unpacked());

        assert_ne!(first, again);
        assert_eq!(first.file_name().unwrap(), "factur-x.xml");
        assert!(fs::read_to_string(&first).unwrap().contains("2026-0815"));
        let mode = |path: &Path| path.metadata().unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(&first), 0o600);
        assert_eq!(mode(&folder), 0o700);
    }

    #[test]
    fn a_program_is_known_as_one_and_can_be_saved() {
        let place = Place::new("program");
        let target = place.0.join("gespeichert.sh");

        let (about, _) = unpack(&LocalFileSystem, &place.pdf(), 1, "pruefen.sh", &place.0).unwrap();
        assert!(about.program);
        save(&LocalFileSystem, &place.pdf(), 1, "pruefen.sh", &target).unwrap();
        assert!(fs::read(&target).unwrap().starts_with(b"#!/bin/sh"));
    }

    #[test]
    fn a_file_the_pdf_no_longer_holds_is_not_taken() {
        let place = Place::new("other");
        let target = place.0.join("x");

        for (index, name) in [(0, "pruefen.sh"), (9, "factur-x.xml")] {
            assert_eq!(
                save(&LocalFileSystem, &place.pdf(), index, name, &target),
                Err(PdfError::NotThere)
            );
        }
        assert!(!target.exists());
    }

    #[test]
    fn saving_all_files_asks_before_it_replaces_one() {
        let place = Place::new("all");
        let folder = place.0.join("ziel");
        fs::create_dir(&folder).unwrap();
        let invoice = folder.join("factur-x.xml");
        fs::write(&invoice, "mine").unwrap();
        let all = |existing| save_all(&LocalFileSystem, &place.pdf(), &folder, existing).unwrap();

        assert_eq!(all(Existing::Ask), ["factur-x.xml"]);
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);

        assert_eq!(all(Existing::Skip), Vec::<String>::new());
        assert_eq!(fs::read_to_string(&invoice).unwrap(), "mine");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 3);

        assert_eq!(all(Existing::Overwrite), Vec::<String>::new());
        assert_ne!(fs::read_to_string(&invoice).unwrap(), "mine");
    }

    #[test]
    fn a_name_leads_out_of_no_folder() {
        assert_eq!(plain_name("../../.bashrc"), "bashrc");
        assert_eq!(plain_name("C:\\Daten\\a b.xml"), "a b.xml");
        assert_eq!(plain_name("a\u{0}\n.xml"), "a.xml");
        assert_eq!(plain_name(".."), "");
        assert!(plain_name(&"ä".repeat(300)).len() <= 200);
    }

    #[test]
    fn two_files_of_one_name_are_told_apart() {
        let file = |name: &str| Embedded {
            about: PdfFile {
                name: name.to_string(),
                bytes: 0,
                media_type: String::new(),
                program: false,
            },
            held: Vec::new(),
        };

        assert_eq!(unused("a.xml", &[]), "a.xml");
        assert_eq!(unused("a.xml", &[file("A.xml")]), "a (2).xml");
        assert_eq!(
            unused("a.xml", &[file("a.xml"), file("a (2).xml")]),
            "a (3).xml"
        );
    }

    #[test]
    fn the_standard_is_read_from_an_attribute_too() {
        assert_eq!(
            said("x pdfaid:part=\"2\" y", "pdfaid:part").as_deref(),
            Some("2")
        );
        assert_eq!(said("nothing", "pdfaid:part"), None);
    }
}
