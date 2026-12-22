//! Whether there is a newer Tower than this one (spec 0002, U1 to U7). Tower asks GitHub for
//! its newest release, at the start and when the user wants to know, and compares the
//! versions. It loads and installs nothing, and it sends nothing about the user.

use std::process::{Command, Stdio};

use serde::Serialize;
use specta::Type;

/// Where GitHub tells the newest release of Tower.
const LATEST_RELEASE: &str =
    "https://api.github.com/repos/wundii/claude-code-tower/releases/latest";
/// Where the page of a release starts; nothing else is offered to the user to open.
const RELEASE_PAGE: &str = "https://github.com/wundii/claude-code-tower/releases/";
/// How long the question may take, in seconds.
const TIME_LIMIT: &str = "8";
/// How many of a release's changes are told; the page of the release has all of them.
const NOTES_LIMIT: usize = 8;

/// What the check found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum UpdateState {
    /// This Tower is the newest one.
    Current,
    /// There is a newer one.
    #[serde(rename_all = "camelCase")]
    Available {
        /// Its version, e.g. `1.2.3`.
        version: String,
        /// The page of its release.
        url: String,
        /// How it gets onto this system, if Tower knows a way for it.
        install: Option<Install>,
        /// What it changes, in the order of its notes; at most [`NOTES_LIMIT`].
        notes: Vec<ReleaseNote>,
        /// The release has more changes than `notes` tells.
        more_notes: bool,
    },
}

/// One change of a release, as its notes tell it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseNote {
    pub kind: NoteKind,
    /// What changes, without the kind in front.
    pub text: String,
}

/// What kind of change a note tells.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum NoteKind {
    /// Tower can do something new.
    Feat,
    /// Something that went wrong works now.
    Fix,
    /// Nothing the user notices.
    Chore,
    /// A note that names no kind.
    Other,
}

/// How a release gets onto a system. Each kind of system Tower is built for has its own way;
/// the UI has a text for each.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Install {
    /// A Debian package from the page of the release, installed with `apt`.
    Deb {
        /// The name of the package, e.g. `Tower_1.2.3_amd64.deb`.
        file: String,
        /// The command that installs it, run in the folder it was loaded to.
        command: String,
        /// Where the package is loaded from, if the release names it.
        download: Option<String>,
    },
}

/// How the release `version` gets onto a system of kind `os` and `architecture` (as
/// `std::env::consts` name them). `None` where no package is built for.
pub fn install_on(os: &str, architecture: &str, version: &str) -> Option<Install> {
    match (os, architecture) {
        ("linux", "x86_64") => {
            let file = format!("Tower_{version}_amd64.deb");

            Some(Install::Deb {
                command: format!("sudo apt install ./{file}"),
                file,
                download: None,
            })
        }
        _ => None,
    }
}

/// The way to install with the address of its package, where the release has a file of
/// that name on its own pages.
fn with_download(install: Install, release: &serde_json::Value) -> Install {
    let Install::Deb { file, command, .. } = install;
    let download = release["assets"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|asset| asset["name"].as_str() == Some(file.as_str()))
        .filter_map(|asset| asset["browser_download_url"].as_str())
        .find(|url| url.starts_with(RELEASE_PAGE))
        .map(str::to_string);

    Install::Deb {
        file,
        command,
        download,
    }
}

/// The changes the notes of a release tell: its list items, each with the kind it names
/// (`- feat: …`). Everything else in the notes is left out.
pub fn notes_of(body: &str) -> Vec<ReleaseNote> {
    body.lines()
        .filter_map(|line| {
            let line = line.trim();
            line.strip_prefix("- ").or_else(|| line.strip_prefix("* "))
        })
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(note)
        .collect()
}

/// One list item as a note. A `!` behind the kind (a change that breaks something) is
/// not told apart.
fn note(item: &str) -> ReleaseNote {
    let typed = item.split_once(": ").and_then(|(kind, text)| {
        let kind = match kind.strip_suffix('!').unwrap_or(kind) {
            "feat" => NoteKind::Feat,
            "fix" => NoteKind::Fix,
            "chore" => NoteKind::Chore,
            _ => return None,
        };

        Some((kind, text.trim()))
    });
    let (kind, text) = typed.unwrap_or((NoteKind::Other, item));

    ReleaseNote {
        kind,
        text: text.to_string(),
    }
}

/// Asks GitHub for the newest release and compares it with `own`. `None` if that is not
/// possible: offline, no program to ask with, an answer that is not understood.
pub fn check(own: &str) -> Option<UpdateState> {
    state_of(own, &fetch(LATEST_RELEASE)?)
}

/// What GitHub's answer about the newest release means for a Tower of version `own`.
/// `None` if the answer is not understood.
pub fn state_of(own: &str, answer: &str) -> Option<UpdateState> {
    let release: serde_json::Value = serde_json::from_str(answer).ok()?;
    let tag = release["tag_name"].as_str()?;
    let version = tag.strip_prefix('v').unwrap_or(tag);
    let latest = numbers(version)?;
    let own = numbers(own)?;

    if latest <= own {
        return Some(UpdateState::Current);
    }
    let url = release["html_url"]
        .as_str()
        .filter(|url| url.starts_with(RELEASE_PAGE))?;

    let mut notes = notes_of(release["body"].as_str().unwrap_or_default());
    let more_notes = notes.len() > NOTES_LIMIT;
    notes.truncate(NOTES_LIMIT);

    Some(UpdateState::Available {
        version: version.to_string(),
        url: url.to_string(),
        install: install_on(std::env::consts::OS, std::env::consts::ARCH, version)
            .map(|install| with_download(install, &release)),
        notes,
        more_notes,
    })
}

/// The three numbers of a version. What follows them (`-rc.1`) is left out.
pub(crate) fn numbers(version: &str) -> Option<(u32, u32, u32)> {
    let plain = version.split(['-', '+']).next()?;
    let mut parts = plain.split('.').map(str::parse::<u32>);
    let numbers = (
        parts.next()?.ok()?,
        parts.next()?.ok()?,
        parts.next()?.ok()?,
    );

    parts.next().is_none().then_some(numbers)
}

/// What the `address` answers, read with a program the system has. `None` if none of them
/// gets an answer.
pub(crate) fn fetch(address: &str) -> Option<String> {
    let attempts: [(&str, &[&str]); 2] = [
        (
            "curl",
            &[
                "--silent",
                "--fail",
                "--location",
                "--max-time",
                TIME_LIMIT,
                "--user-agent",
                "Tower",
                address,
            ],
        ),
        (
            "wget",
            &[
                "--quiet",
                "--output-document=-",
                "--timeout",
                TIME_LIMIT,
                "--tries=1",
                "--user-agent=Tower",
                address,
            ],
        ),
    ];

    attempts.iter().find_map(|(program, arguments)| {
        let output = Command::new(program)
            .args(*arguments)
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
            .ok()?;

        output
            .status
            .success()
            .then(|| String::from_utf8_lossy(&output.stdout).into_owned())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answer(tag: &str) -> String {
        format!(r#"{{"tag_name":"{tag}","html_url":"{RELEASE_PAGE}tag/{tag}"}}"#)
    }

    #[test]
    fn a_newer_release_is_available_with_its_page() {
        assert_eq!(
            state_of("0.2.0", &answer("v0.3.0")),
            Some(UpdateState::Available {
                version: "0.3.0".to_string(),
                url: format!("{RELEASE_PAGE}tag/v0.3.0"),
                install: install_on(std::env::consts::OS, std::env::consts::ARCH, "0.3.0"),
                notes: Vec::new(),
                more_notes: false,
            })
        );
    }

    fn note_of(kind: NoteKind, text: &str) -> ReleaseNote {
        ReleaseNote {
            kind,
            text: text.to_string(),
        }
    }

    #[test]
    fn the_notes_of_a_release_are_its_list_items_with_their_kind() {
        let body = "Intro\r\n\r\n- feat: Bilder\r\n- fix!: Kästchen\n* chore: Build\n- Ohne Art: bleibt\n-\n";

        assert_eq!(
            notes_of(body),
            vec![
                note_of(NoteKind::Feat, "Bilder"),
                note_of(NoteKind::Fix, "Kästchen"),
                note_of(NoteKind::Chore, "Build"),
                note_of(NoteKind::Other, "Ohne Art: bleibt"),
            ]
        );
    }

    #[test]
    fn a_release_tells_its_first_notes_and_that_there_are_more() {
        let items = (0..=NOTES_LIMIT)
            .map(|n| format!("- fix: {n}"))
            .collect::<Vec<_>>()
            .join("\n");
        let answer = serde_json::json!({
            "tag_name": "v0.3.0",
            "html_url": format!("{RELEASE_PAGE}tag/v0.3.0"),
            "body": items,
        })
        .to_string();

        let Some(UpdateState::Available {
            notes, more_notes, ..
        }) = state_of("0.2.0", &answer)
        else {
            panic!("a newer release is available");
        };

        assert_eq!(notes.len(), NOTES_LIMIT);
        assert_eq!(notes[0], note_of(NoteKind::Fix, "0"));
        assert!(more_notes);
    }

    #[test]
    fn the_package_is_loaded_from_the_pages_of_the_release_only() {
        let install = install_on("linux", "x86_64", "1.2.3").expect("a way for linux");
        let from = |url: &str| {
            let release = serde_json::json!({"assets": [
                {"name": "other.txt", "browser_download_url": format!("{RELEASE_PAGE}download/v1.2.3/other.txt")},
                {"name": "Tower_1.2.3_amd64.deb", "browser_download_url": url},
            ]});
            let Install::Deb { download, .. } = with_download(install.clone(), &release);

            download
        };
        let own = format!("{RELEASE_PAGE}download/v1.2.3/Tower_1.2.3_amd64.deb");

        assert_eq!(from(&own), Some(own.clone()));
        assert_eq!(from("https://example.org/Tower_1.2.3_amd64.deb"), None);
        assert_eq!(
            with_download(install.clone(), &serde_json::json!({})),
            install
        );
    }

    #[test]
    fn a_release_is_installed_as_a_debian_package_on_linux() {
        assert_eq!(
            install_on("linux", "x86_64", "1.2.3"),
            Some(Install::Deb {
                file: "Tower_1.2.3_amd64.deb".to_string(),
                command: "sudo apt install ./Tower_1.2.3_amd64.deb".to_string(),
                download: None,
            })
        );
    }

    #[test]
    fn a_system_without_a_package_gets_no_way_to_install() {
        assert_eq!(install_on("linux", "aarch64", "1.2.3"), None);
        assert_eq!(install_on("macos", "aarch64", "1.2.3"), None);
        assert_eq!(install_on("windows", "x86_64", "1.2.3"), None);
    }

    #[test]
    fn versions_are_compared_as_numbers() {
        assert!(matches!(
            state_of("0.9.0", &answer("v0.10.0")),
            Some(UpdateState::Available { .. })
        ));
        assert_eq!(
            state_of("1.0.0", &answer("v0.10.0")),
            Some(UpdateState::Current)
        );
    }

    #[test]
    fn the_same_or_an_older_release_means_current() {
        assert_eq!(
            state_of("0.3.0", &answer("v0.3.0")),
            Some(UpdateState::Current)
        );
        assert_eq!(
            state_of("0.4.0", &answer("0.3.9")),
            Some(UpdateState::Current)
        );
    }

    #[test]
    fn an_answer_that_is_not_understood_means_nothing() {
        for answer in [
            "",
            "<html>",
            "{}",
            r#"{"tag_name":"latest"}"#,
            r#"{"message":"rate limit"}"#,
        ] {
            assert_eq!(state_of("0.3.0", answer), None, "{answer}");
        }
    }

    #[test]
    fn a_release_whose_page_is_elsewhere_is_not_offered() {
        let elsewhere = r#"{"tag_name":"v9.0.0","html_url":"https://example.org/x"}"#;

        assert_eq!(state_of("0.3.0", elsewhere), None);
    }
}
