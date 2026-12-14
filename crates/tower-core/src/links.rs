//! What Tower hands to the user's browser: an address on the web from a conversation, and a
//! page (an `.htm` or `.html` file) that a session wrote, when the user asks for it. Nothing
//! else is opened this way, so a text Claude wrote cannot start a program or open another file.

use std::io;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::Value;

/// The tools that write a file, whose page the user can open.
const WRITING_TOOLS: [&str; 3] = ["Write", "Edit", "MultiEdit"];

/// The program of the desktop that opens an address with the user's browser.
const PROGRAM: &str = "xdg-open";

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

/// Opens the address in the user's browser.
///
/// # Errors
///
/// Fails if the address is none on the web, or if the browser cannot be started.
pub fn open(address: &str) -> io::Result<()> {
    if !is_web_link(address) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "not an address on the web",
        ));
    }

    hand_over(address)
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

/// Opens the page in the user's browser.
///
/// # Errors
///
/// Fails if the path is none of a page, if there is no such file, or if the browser cannot
/// be started.
pub fn open_page(path: &str) -> io::Result<()> {
    if !is_page(path) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "not a page"));
    }
    if !Path::new(path).is_file() {
        return Err(io::Error::new(io::ErrorKind::NotFound, "no such page"));
    }

    hand_over(path)
}

/// Starts the desktop's program with one address or path that was checked before.
fn hand_over(target: &str) -> io::Result<()> {
    // The browser lives on after Tower; nothing of it is read or waited for.
    Command::new(PROGRAM)
        .arg(target)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|_| ())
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
        let error = open_page("/etc/passwd").unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);

        let error = open_page("/there/is/no/such/page.html").unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::NotFound);
    }

    #[test]
    fn what_is_no_web_link_is_not_opened() {
        let error = open("file:///etc/passwd").unwrap_err();

        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);
    }
}
