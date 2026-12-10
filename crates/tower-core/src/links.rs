//! Links in a conversation: Tower hands an address on the web to the user's browser. Nothing
//! else is opened this way, so a text Claude wrote cannot start a program or open a file.

use std::io;
use std::process::{Command, Stdio};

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

    // The browser lives on after Tower; nothing of it is read or waited for.
    Command::new(PROGRAM)
        .arg(address)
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
    fn what_is_no_web_link_is_not_opened() {
        let error = open("file:///etc/passwd").unwrap_err();

        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);
    }
}
