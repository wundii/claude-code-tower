//! Whether there is a newer Tower than this one (spec 0002, U1 to U6). Tower asks GitHub once
//! for its newest release and compares the versions. It loads and installs nothing, and it
//! sends nothing about the user. If the question cannot be asked or answered, nothing
//! happens.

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

/// What the check found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum UpdateState {
    /// This Tower is the newest one.
    Current,
    /// There is a newer one.
    Available {
        /// Its version, e.g. `1.2.3`.
        version: String,
        /// The page of its release.
        url: String,
        /// How it gets onto this system, if Tower knows a way for it.
        install: Option<Install>,
    },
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
    },
}

/// How the release `version` gets onto a system of kind `os` and `architecture` (as
/// `std::env::consts` name them). `None` where no package is built for.
pub fn install_on(os: &str, architecture: &str, version: &str) -> Option<Install> {
    match (os, architecture) {
        ("linux", "x86_64") => Some(Install::Deb {
            file: format!("Tower_{version}_amd64.deb"),
        }),
        _ => None,
    }
}

/// Asks GitHub for the newest release and compares it with `own`. `None` if that is not
/// possible: offline, no program to ask with, an answer that is not understood.
pub fn check(own: &str) -> Option<UpdateState> {
    state_of(own, &fetch()?)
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

    Some(UpdateState::Available {
        version: version.to_string(),
        url: url.to_string(),
        install: install_on(std::env::consts::OS, std::env::consts::ARCH, version),
    })
}

/// The three numbers of a version. What follows them (`-rc.1`) is left out.
fn numbers(version: &str) -> Option<(u32, u32, u32)> {
    let plain = version.split(['-', '+']).next()?;
    let mut parts = plain.split('.').map(str::parse::<u32>);
    let numbers = (
        parts.next()?.ok()?,
        parts.next()?.ok()?,
        parts.next()?.ok()?,
    );

    parts.next().is_none().then_some(numbers)
}

/// GitHub's answer, read with a program the system has. `None` if none of them gets one.
fn fetch() -> Option<String> {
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
                LATEST_RELEASE,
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
                LATEST_RELEASE,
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
            })
        );
    }

    #[test]
    fn a_release_is_installed_as_a_debian_package_on_linux() {
        assert_eq!(
            install_on("linux", "x86_64", "1.2.3"),
            Some(Install::Deb {
                file: "Tower_1.2.3_amd64.deb".to_string()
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
