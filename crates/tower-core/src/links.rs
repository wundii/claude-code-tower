//! What Tower hands to the desktop when the user asks for it: an address on the web from a
//! conversation and a page (an `.htm` or `.html` file) that a session wrote go to the browser,
//! a file named by a `file://` address to the program the desktop has for it. A file that is
//! a program itself is not opened, so a text Claude wrote cannot start one.

use std::io::{self, Read};
use std::os::unix::ffi::OsStringExt;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

use serde_json::Value;

/// The tools that write a file, whose page the user can open.
const WRITING_TOOLS: [&str; 3] = ["Write", "Edit", "MultiEdit"];

/// Whether the address is one on the web, written in full: `http://` or `https://`, without
/// blanks or control characters.
pub fn is_web_link(address: &str) -> bool {
    let rest = address
        .strip_prefix("https://")
        .or_else(|| address.strip_prefix("http://"));

    rest.is_some_and(|rest| {
        !rest.is_empty()
            && !address
                .chars()
                .any(|character| character.is_whitespace() || character.is_control())
    })
}

/// Refuses what is no address on the web.
pub(crate) fn check_link(address: &str) -> io::Result<()> {
    if is_web_link(address) {
        return Ok(());
    }
    Err(io::Error::new(
        io::ErrorKind::InvalidInput,
        "not an address on the web",
    ))
}

/// The endings of files that start something when they are opened.
const STARTERS: [&str; 5] = ["desktop", "appimage", "jar", "exe", "msi"];

/// The file or folder a `file://` address names on this machine, e.g. `/home/me/a b.html` for
/// `file:///home/me/a%20b.html`. `None` for any other address.
pub fn file_of(address: &str) -> Option<PathBuf> {
    let rest = address.strip_prefix("file://")?;
    let path = rest.strip_prefix("localhost").unwrap_or(rest);
    // Where to begin in a page is not part of the file's name; a `#` in a name is written `%23`.
    let path = path.split(['#', '?']).next().unwrap_or_default();
    if !path.starts_with('/') {
        return None;
    }

    let decoded = decode(path);
    let fits = !decoded.iter().any(u8::is_ascii_control);
    fits.then(|| PathBuf::from(std::ffi::OsString::from_vec(decoded)))
}

/// Puts the bytes written as `%20` back in. A `%` that begins none stays as it is.
fn decode(text: &str) -> Vec<u8> {
    let bytes = text.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        let written = text
            .get(at + 1..at + 3)
            .filter(|digits| bytes[at] == b'%' && digits.chars().all(|c| c.is_ascii_hexdigit()))
            .and_then(|digits| u8::from_str_radix(digits, 16).ok());
        decoded.push(written.unwrap_or(bytes[at]));
        at += if written.is_some() { 3 } else { 1 };
    }

    decoded
}

/// Refuses what is not there and what would start a program.
pub(crate) fn check_file(path: &Path) -> io::Result<()> {
    // What a link points to counts, not the link.
    let path = path.canonicalize()?;
    if path.is_dir() {
        return Ok(());
    }
    if !path.is_file() || is_program(&path)? {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "a program is not opened",
        ));
    }
    Ok(())
}

/// Whether opening the file could start it: by its ending, or because it may be run and
/// begins like a program or a script.
fn is_program(path: &Path) -> io::Result<bool> {
    let ending = path
        .extension()
        .and_then(|extension| extension.to_str())
        .map(str::to_ascii_lowercase);
    if ending.is_some_and(|ending| STARTERS.contains(&ending.as_str())) {
        return Ok(true);
    }
    if path.metadata()?.permissions().mode() & 0o111 == 0 {
        return Ok(false);
    }

    let mut start = Vec::new();
    std::fs::File::open(path)?.take(4).read_to_end(&mut start)?;
    Ok(start.starts_with(b"#!") || start.starts_with(b"\x7fELF"))
}

/// Whether the path is one of a page: written in full from the root, without control
/// characters, and ending in `.htm` or `.html`.
pub fn is_page(path: &str) -> bool {
    let extension = Path::new(path)
        .extension()
        .and_then(|extension| extension.to_str())
        .map(str::to_ascii_lowercase);

    path.starts_with('/')
        && !path.chars().any(char::is_control)
        && matches!(extension.as_deref(), Some("htm" | "html"))
}

/// The page a tool call wrote: the file of `Write`, `Edit` or `MultiEdit`, if it is a page.
pub(crate) fn written_page(tool: &str, input: &Value) -> Option<String> {
    let path = input["file_path"].as_str()?;

    (WRITING_TOOLS.contains(&tool) && is_page(path)).then(|| path.to_string())
}

/// Refuses what is no page or is not there.
pub(crate) fn check_page(path: &str) -> io::Result<()> {
    if !is_page(path) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "not a page"));
    }
    if !Path::new(path).is_file() {
        return Err(io::Error::new(io::ErrorKind::NotFound, "no such page"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_address_on_the_web_is_a_web_link() {
        assert!(is_web_link("https://example.org/doku?a=1#teil"));
        assert!(is_web_link("http://localhost:5173"));
    }

    #[test]
    fn anything_else_is_no_web_link() {
        for address in [
            "",
            "https://",
            "file:///etc/passwd",
            "docs/befehle.md",
            "javascript:alert(1)",
            "https://example.org/a b",
            "https://example.org/\n--version",
            "-https://example.org",
        ] {
            assert!(!is_web_link(address), "{address}");
        }
    }

    #[test]
    fn a_file_address_names_a_file_of_this_machine() {
        let file = |address: &str| file_of(address).map(|path| path.display().to_string());

        assert_eq!(file("file:///a/b.html").as_deref(), Some("/a/b.html"));
        assert_eq!(
            file("file://localhost/a/%C3%BCber%20uns%23.html#teil").as_deref(),
            Some("/a/über uns#.html")
        );
        assert_eq!(file("file:///a/100%.txt").as_deref(), Some("/a/100%.txt"));
        assert_eq!(file("file:///a/5%ü.txt").as_deref(), Some("/a/5%ü.txt"));
        for address in [
            "file://server/a",
            "file:a",
            "/a/b",
            "file:///a%0Ab",
            "https://x.org",
        ] {
            assert_eq!(file(address), None, "{address}");
        }
    }

    #[test]
    fn a_file_is_opened_if_it_is_there_and_no_program() {
        let folder = std::env::temp_dir().join(format!("tower-links-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let write = |name: &str, text: &str, mode: u32| {
            let path = folder.join(name);
            std::fs::write(&path, text).unwrap();
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(mode)).unwrap();
            path
        };
        let page = write("a.html", "<p>", 0o644);
        // On some disks every file may be run.
        let marked = write("b.png", "PNG", 0o755);
        let script = write("c.sh", "#!/bin/sh\n", 0o755);
        let source = write("d.sh", "#!/bin/sh\n", 0o644);
        let starter = write("e.desktop", "[Desktop Entry]", 0o644);
        let hidden = folder.join("f.html");
        std::os::unix::fs::symlink(&script, &hidden).unwrap();

        for path in [&page, &marked, &source, &folder] {
            assert!(check_file(path).is_ok(), "{path:?}");
        }
        for path in [&script, &starter, &hidden, &folder.join("gone.html")] {
            assert!(check_file(path).is_err(), "{path:?}");
        }
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_page_is_a_full_path_to_an_html_file() {
        assert!(is_page("/work/site/index.html"));
        assert!(is_page("/tmp/Bericht.HTM"));

        for path in [
            "",
            "index.html",
            "/work/notes.md",
            "/work/html",
            "https://example.org/a.html",
            "-/a.html",
            "/work/a\n.html",
        ] {
            assert!(!is_page(path), "{path}");
        }
    }

    #[test]
    fn only_a_tool_that_writes_a_page_has_one() {
        let page = serde_json::json!({ "file_path": "/work/a.html" });

        assert_eq!(
            written_page("Write", &page).as_deref(),
            Some("/work/a.html")
        );
        assert_eq!(written_page("Edit", &page).as_deref(), Some("/work/a.html"));
        assert_eq!(written_page("Read", &page), None);
        assert_eq!(
            written_page("Write", &serde_json::json!({ "file_path": "/work/a.rs" })),
            None
        );
        assert_eq!(
            written_page("Bash", &serde_json::json!({ "command": "ls" })),
            None
        );
    }

    #[test]
    fn what_is_no_page_or_is_not_there_is_not_opened() {
        let error = check_page("/etc/passwd").unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);

        let error = check_page("/there/is/no/such/page.html").unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::NotFound);
    }

    #[test]
    fn what_is_no_web_link_is_not_opened() {
        let error = check_link("file:///etc/passwd").unwrap_err();

        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);
    }
}
