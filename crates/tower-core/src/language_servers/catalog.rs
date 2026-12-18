//! The language servers Tower knows (spec 0035, L1). A new language or a new version comes
//! only with a change here (ADR 0022).

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;

/// A language server Tower can load and start.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LanguageServerKind {
    /// `PHPantom` for PHP.
    Php,
    /// `rust-analyzer` for Rust.
    Rust,
}

/// How the program is packed in the download.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Packing {
    /// A `.tar.gz` with the program at its top.
    TarGz,
    /// The program alone, compressed with gzip.
    Gzip,
}

/// Where the program of a language server comes from.
pub(super) struct Source {
    pub address: String,
    /// SHA-256 of the archive.
    pub checksum: String,
    pub bytes: u64,
    pub packing: Packing,
}

impl LanguageServerKind {
    pub const ALL: [Self; 2] = [Self::Php, Self::Rust];

    /// The program's name as people know it.
    pub fn name(self) -> &'static str {
        match self {
            Self::Php => "PHPantom",
            Self::Rust => "rust-analyzer",
        }
    }

    /// Its name in file and folder names.
    pub(super) fn id(self) -> &'static str {
        match self {
            Self::Php => "phpantom",
            Self::Rust => "rust-analyzer",
        }
    }

    pub fn version(self) -> &'static str {
        match self {
            Self::Php => "1.1.0",
            Self::Rust => "2026-12-14",
        }
    }

    /// The endings of the files it reads, in small letters.
    pub fn endings(self) -> &'static [&'static str] {
        match self {
            Self::Php => &["php"],
            Self::Rust => &["rs"],
        }
    }

    /// The program inside the archive.
    pub(super) fn program_name(self) -> &'static str {
        match self {
            Self::Php => "phpantom_lsp",
            Self::Rust => "rust-analyzer",
        }
    }

    /// What the program is started with to talk over stdin and stdout.
    pub(super) fn arguments(self) -> &'static [&'static str] {
        match self {
            Self::Php => &["--stdio"],
            Self::Rust => &[],
        }
    }

    /// A program it needs on the computer to understand a project, which Tower does not load.
    pub fn needs(self) -> Option<&'static str> {
        match self {
            Self::Php => None,
            Self::Rust => Some("cargo"),
        }
    }

    /// Whether it tells when it has read the project (`experimental/serverStatus`), so that
    /// Tower waits for that before it asks for the colours.
    pub(super) fn reports_status(self) -> bool {
        matches!(self, Self::Rust)
    }

    /// Tower's settings for it, sent at the start and whenever it asks. `rust-analyzer` runs
    /// no code of the project: no build scripts, no proc macros, no `cargo check`.
    pub(super) fn settings(self) -> Value {
        match self {
            Self::Php => Value::Null,
            Self::Rust => json!({
                "cargo": { "buildScripts": { "enable": false } },
                "procMacro": { "enable": false },
                "checkOnSave": false,
                "files": { "watcher": "server" },
            }),
        }
    }

    /// How large the download is, in megabytes.
    pub fn megabytes(self) -> u32 {
        u32::try_from(self.source().bytes.div_ceil(1_000_000)).unwrap_or(u32::MAX)
    }

    /// The archive for this computer. Tower loads them for Linux on `x86_64` only for now.
    pub(super) fn source(self) -> Source {
        match self {
            Self::Php => Source {
                address: format!(
                    "https://github.com/PHPantom-dev/phpantom_lsp/releases/download/{}/phpantom_lsp-x86_64-unknown-linux-gnu.tar.gz",
                    self.version()
                ),
                checksum: "f374e72ebd51d5e991bb0e7e395ec3a49b3dc75f101e69e4743f908515e9d7e7"
                    .to_string(),
                bytes: 22_091_197,
                packing: Packing::TarGz,
            },
            Self::Rust => Source {
                address: format!(
                    "https://github.com/rust-lang/rust-analyzer/releases/download/{}/rust-analyzer-x86_64-unknown-linux-gnu.gz",
                    self.version()
                ),
                checksum: "44c2436c03cc11c5d937bcb6724f7af28ee82912bc8dfd40d93d552b4f683584"
                    .to_string(),
                bytes: 15_791_723,
                packing: Packing::Gzip,
            },
        }
    }
}
