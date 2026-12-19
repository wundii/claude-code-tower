//! Language servers that read a project and tell what its names are and where they are
//! defined (spec 0035, ADR 0022). Tower knows a fixed list of them; the user switches each
//! on in the settings, and Tower loads its program from the net then.

mod catalog;
mod client;
mod install;
mod pool;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};
use specta::Type;

pub use catalog::LanguageServerKind;
pub use client::{CodePlace, CodeToken, CodeTokenKind};
pub use install::InstallError;
use install::ServerFiles;
use pool::{Pool, ProgramStarter, Starter};

/// What the settings show of a language server.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LanguageServerState {
    pub kind: LanguageServerKind,
    /// The program, e.g. `PHPantom`.
    pub name: String,
    pub version: String,
    /// How large the download is, in megabytes.
    pub megabytes: u32,
    /// The user wants it.
    pub enabled: bool,
    /// Its program is on the disk.
    pub installed: bool,
    /// What it said when it stopped working, until it works again (spec 0035, L5).
    pub problem: Option<String>,
    /// A program it needs that this computer lacks, e.g. `cargo`. Until it is there, the
    /// language server does not run (spec 0036, R2).
    pub missing: Option<String>,
}

/// What the user switched on, kept in a file of Tower.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    #[serde(default)]
    enabled: Vec<LanguageServerKind>,
}

/// The language servers of this Tower: what the user switched on and their programs.
pub struct LanguageServers {
    settings_file: PathBuf,
    settings: Mutex<Settings>,
    files: ServerFiles,
    pool: Pool,
}

impl LanguageServers {
    /// `folder` holds the programs and Tower's settings for them, `settings_file` what the
    /// user switched on.
    pub fn new(folder: PathBuf, settings_file: PathBuf) -> Self {
        let programs = ServerFiles::new(folder.clone());
        let starter = ProgramStarter {
            program: Box::new(move |kind| programs.is_there(kind).then(|| programs.program(kind))),
            config_home: folder.join("settings"),
        };
        Self::with_files(ServerFiles::new(folder), settings_file, Box::new(starter))
    }

    fn with_files(files: ServerFiles, settings_file: PathBuf, starter: Box<dyn Starter>) -> Self {
        let settings = fs::read_to_string(&settings_file)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self {
            settings_file,
            settings: Mutex::new(settings),
            files,
            pool: Pool::new(starter),
        }
    }

    fn settings(&self) -> MutexGuard<'_, Settings> {
        self.settings.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Every language server Tower knows, with what the user set and what is on the disk.
    pub fn list(&self) -> Vec<LanguageServerState> {
        let enabled = self.settings().enabled.clone();
        LanguageServerKind::ALL
            .into_iter()
            .map(|kind| LanguageServerState {
                kind,
                name: kind.name().to_string(),
                version: kind.version().to_string(),
                megabytes: kind.megabytes(),
                enabled: enabled.contains(&kind),
                installed: self.files.is_there(kind),
                problem: self.pool.problem(kind),
                missing: kind
                    .needs()
                    .filter(|program| !is_on_computer(program))
                    .map(str::to_string),
            })
            .collect()
    }

    /// Whether the user wants this one, its program is there to be started and what it
    /// needs is on the computer.
    pub fn is_ready(&self, kind: LanguageServerKind) -> bool {
        self.settings().enabled.contains(&kind)
            && self.files.is_there(kind)
            && kind.needs().is_none_or(is_on_computer)
    }

    /// The program to start for this one, if it is there.
    pub fn program(&self, kind: LanguageServerKind) -> Option<PathBuf> {
        self.files.is_there(kind).then(|| self.files.program(kind))
    }

    /// Switches a language server on. Loads its program first if it is not there; tells
    /// `on_progress` how far that is, in percent. Stays off if it does not arrive.
    ///
    /// # Errors
    ///
    /// Fails if a program is being loaded already, if the user cancels, if it does not
    /// arrive whole, or if the setting cannot be written down.
    pub fn enable(
        &self,
        kind: LanguageServerKind,
        on_progress: &dyn Fn(u32),
    ) -> Result<(), InstallError> {
        if !self.files.is_there(kind) {
            self.files.load(kind, on_progress)?;
        }
        self.store(|settings| {
            if !settings.enabled.contains(&kind) {
                settings.enabled.push(kind);
            }
        })
    }

    /// Switches a language server off. Its program stays on the disk.
    ///
    /// # Errors
    ///
    /// Fails if the setting cannot be written down.
    pub fn disable(&self, kind: LanguageServerKind) -> Result<(), InstallError> {
        self.pool.stop(kind);
        self.store(|settings| settings.enabled.retain(|one| *one != kind))
    }

    /// Puts the program a language server needs on the computer: loads its installer,
    /// checks it and runs it (spec 0036, R6). Tells `on_progress` how far the loading is, in
    /// percent; at 100 the installer runs. A language server that ran without it starts
    /// anew at the next file.
    ///
    /// # Errors
    ///
    /// Fails like loading a program, if the user cancels, or with the last words of the
    /// installer if it does not get through.
    pub fn install_missing(
        &self,
        kind: LanguageServerKind,
        on_progress: &dyn Fn(u32),
    ) -> Result<(), InstallError> {
        let Some(installer) = kind.installer() else {
            return Ok(());
        };
        self.files.install(installer, on_progress)?;
        self.pool.stop(kind);
        Ok(())
    }

    /// Stops loading a program or running an installer, if it is under way.
    pub fn cancel(&self) {
        self.files.cancel();
    }

    /// Removes the program of a language server and switches it off.
    ///
    /// # Errors
    ///
    /// Fails if its folder cannot be removed or the setting cannot be written down.
    pub fn remove(&self, kind: LanguageServerKind) -> Result<(), InstallError> {
        self.disable(kind)?;
        self.files.remove(kind)
    }

    fn store(&self, change: impl FnOnce(&mut Settings)) -> Result<(), InstallError> {
        let mut settings = self.settings();
        let mut changed = settings.clone();
        change(&mut changed);
        let text =
            serde_json::to_string_pretty(&changed).map_err(|error| InstallError::Failed {
                reason: error.to_string(),
            })?;
        if let Some(parent) = self.settings_file.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&self.settings_file, text)?;
        *settings = changed;
        Ok(())
    }

    /// The colours of the names in a file of the project at `root`, if a language server
    /// for it is switched on and answers (spec 0035, F1).
    pub fn tokens(&self, root: &Path, path: &Path, text: &str) -> Option<Vec<CodeToken>> {
        let kind = Self::for_file(path)?;
        if !self.is_ready(kind) {
            return None;
        }
        self.pool.client(kind, root)?.tokens(path, text).ok()
    }

    /// Where the name at a place of a file of the project at `root` is defined (spec 0035,
    /// S1 to S5). Empty without a language server or an answer.
    pub fn definitions(
        &self,
        root: &Path,
        path: &Path,
        text: &str,
        line: u32,
        column: u32,
    ) -> Vec<CodePlace> {
        let Some(kind) = Self::for_file(path).filter(|kind| self.is_ready(*kind)) else {
            return Vec::new();
        };
        self.pool
            .client(kind, root)
            .and_then(|client| client.definitions(path, text, line, column).ok())
            .unwrap_or_default()
            .into_iter()
            .filter(|place| Path::new(&place.path).is_file())
            .map(|mut place| {
                place.line_text = line_of(&place.path, place.line);
                place
            })
            .collect()
    }

    /// The language server for a file, by its ending, if Tower knows one.
    pub fn for_file(path: &Path) -> Option<LanguageServerKind> {
        let ending = path.extension()?.to_str()?.to_ascii_lowercase();
        LanguageServerKind::ALL
            .into_iter()
            .find(|kind| kind.endings().contains(&ending.as_str()))
    }
}

#[cfg(test)]
mod tests;

/// The text of a line of a file, without the spaces around it; empty if it cannot be read.
fn line_of(path: &str, line: u32) -> String {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| {
            text.lines()
                .nth(usize::try_from(line).ok()?)
                .map(|found| found.trim().to_string())
        })
        .unwrap_or_default()
}

/// Whether a program is where the language servers look for it: on the `PATH` or among
/// the programs of rustup (`$CARGO_HOME/bin`, `~/.cargo/bin`).
fn is_on_computer(program: &str) -> bool {
    search_folders()
        .iter()
        .any(|folder| folder.join(program).is_file())
}

/// The `PATH` of Tower, followed by the folders of rustup. A Tower started from the menu
/// often has a `PATH` without `~/.cargo/bin`, and cargo installed by Tower lands there.
fn search_folders() -> Vec<PathBuf> {
    let mut folders: Vec<PathBuf> =
        std::env::var_os("PATH").map_or_default(|path| std::env::split_paths(&path).collect());
    if let Some(cargo_home) = std::env::var_os("CARGO_HOME") {
        folders.push(PathBuf::from(cargo_home).join("bin"));
    }
    if let Some(home) = std::env::var_os("HOME") {
        folders.push(PathBuf::from(home).join(".cargo").join("bin"));
    }
    folders
}

/// The `PATH` a language server is started with, so that it finds what it needs where
/// Tower found it.
fn search_path() -> Option<std::ffi::OsString> {
    std::env::join_paths(search_folders()).ok()
}

#[cfg(test)]
fn test_source(
    origin: &Path,
    checksum: &str,
    bytes: u64,
    packing: catalog::Packing,
) -> catalog::Source {
    catalog::Source {
        address: format!("file://{}", origin.display()),
        checksum: checksum.to_string(),
        bytes,
        packing,
    }
}
