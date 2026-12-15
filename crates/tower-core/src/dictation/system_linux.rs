//! Linux: what dictation finds on the system, and how the user gets what is missing.

use std::path::Path;
use std::process::{Command, Stdio};

/// The device of the NPU, as the kernel's driver names it.
const NPU_DEVICE: &str = "/dev/accel/accel0";

/// The packages of Debian and Ubuntu with what is needed.
const RECORDER_PACKAGE: &str = "pipewire-bin";
const SPEECH_PACKAGE: &str = "whisper.cpp";
/// Without the first one whisper.cpp leaves the graphics unit alone and takes the CPU.
const SPEECH_EXTRAS: [&str; 2] = ["libggml0-backend-vulkan", "curl"];

pub fn has_npu() -> bool {
    Path::new(NPU_DEVICE).exists()
}

/// Whether the system finds a program of this name.
pub fn has_program(name: &str) -> bool {
    std::env::var_os("PATH")
        .is_some_and(|path| std::env::split_paths(&path).any(|folder| folder.join(name).is_file()))
}

/// What the system can install.
pub trait Packages: Send + Sync {
    /// Whether there is a package of this name.
    fn offers(&self, package: &str) -> bool;
}

/// The packages of apt. A system without apt offers none.
pub struct AptPackages;

impl Packages for AptPackages {
    fn offers(&self, package: &str) -> bool {
        Command::new("apt-cache")
            .args(["policy", package])
            // The answer is read below, so it must not be translated.
            .env("LC_ALL", "C")
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
            .is_ok_and(|output| has_candidate(&String::from_utf8_lossy(&output.stdout)))
    }
}

/// Whether `apt-cache policy` names a version that can be installed. About a package it has
/// never heard of it says nothing.
fn has_candidate(policy: &str) -> bool {
    policy
        .lines()
        .filter_map(|line| line.trim().strip_prefix("Candidate:"))
        .any(|version| version.trim() != "(none)")
}

/// How the user gets what is missing.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct InstallHelp {
    /// The command that installs what the system offers. `None` if there is nothing to do.
    pub command: Option<String>,
    /// What is missing and not offered by the system.
    pub not_offered: Vec<String>,
}

pub fn install_help(
    packages: &dyn Packages,
    recorder_missing: bool,
    speech_missing: bool,
) -> InstallHelp {
    let mut wanted = Vec::new();
    let mut not_offered = Vec::new();

    if recorder_missing {
        if packages.offers(RECORDER_PACKAGE) {
            wanted.push(RECORDER_PACKAGE);
        } else {
            not_offered.push(RECORDER_PACKAGE.to_string());
        }
    }
    if speech_missing {
        if packages.offers(SPEECH_PACKAGE) {
            wanted.push(SPEECH_PACKAGE);
            // apt installs nothing at all if it does not know one of the names.
            wanted.extend(SPEECH_EXTRAS.iter().filter(|extra| packages.offers(extra)));
        } else {
            not_offered.push(SPEECH_PACKAGE.to_string());
        }
    }

    InstallHelp {
        command: (!wanted.is_empty()).then(|| format!("sudo apt install {}", wanted.join(" "))),
        not_offered,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_only_programs_that_are_there() {
        assert!(has_program("sh"));
        assert!(!has_program("tower-test-no-such-program"));
    }

    /// A system that offers these packages.
    struct Offers(&'static [&'static str]);

    impl Packages for Offers {
        fn offers(&self, package: &str) -> bool {
            self.0.contains(&package)
        }
    }

    const ALL: Offers = Offers(&[
        "pipewire-bin",
        "whisper.cpp",
        "libggml0-backend-vulkan",
        "curl",
    ]);

    #[test]
    fn the_command_names_only_what_is_missing() {
        let command = |recorder, speech| install_help(&ALL, recorder, speech).command;

        assert_eq!(command(false, false), None);
        assert_eq!(
            command(true, false).as_deref(),
            Some("sudo apt install pipewire-bin")
        );
        assert_eq!(
            command(true, true).as_deref(),
            Some("sudo apt install pipewire-bin whisper.cpp libggml0-backend-vulkan curl")
        );
    }

    #[test]
    fn what_the_system_does_not_offer_is_not_in_the_command() {
        let help = install_help(&Offers(&["pipewire-bin", "curl"]), true, true);

        assert_eq!(
            help.command.as_deref(),
            Some("sudo apt install pipewire-bin")
        );
        assert_eq!(help.not_offered, ["whisper.cpp"]);
    }

    #[test]
    fn an_extra_that_is_not_offered_does_not_spoil_the_command() {
        let help = install_help(&Offers(&["whisper.cpp", "curl"]), false, true);

        assert_eq!(
            help.command.as_deref(),
            Some("sudo apt install whisper.cpp curl")
        );
        assert_eq!(help.not_offered, [] as [String; 0]);
    }

    #[test]
    fn a_package_is_offered_if_apt_names_a_version() {
        let offered = "whisper.cpp:\n  Installed: (none)\n  Candidate: 1.8.3+dfsg-2\n";
        let known_only = "whisper.cpp:\n  Installed: (none)\n  Candidate: (none)\n";

        assert!(has_candidate(offered));
        assert!(!has_candidate(known_only));
        assert!(!has_candidate(""));
    }
}
