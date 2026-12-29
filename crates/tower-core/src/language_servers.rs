//! Language servers that read a project and tell what its names are and where they are
//! defined (spec 0035, ADR 0022). Tower knows a fixed list of them; the user switches each
//! on in the settings, and Tower loads its program from the net then.

mod catalog;
mod client;
mod disk;
pub mod editing;
mod install;
mod pool;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;

pub use catalog::LanguageServerKind;
use client::LspClient;
pub use client::{ClientError, CodePlace, CodeToken, CodeTokenKind};
use disk::ProjectFiles;
use editing::{CodeCompletionInfo, CodeCompletions, CodeName, CodeProblem, WorkspaceChange};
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

/// Whether a language server can say something about a file, and why not.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CodeSupport {
    /// It is switched on and there is all it needs.
    Ready,
    /// It still reads the project and cannot say anything yet.
    Reading,
    /// There is one for the language, but the user has not switched it on.
    Off,
    /// It is switched on, but its program or what that needs is not on the computer.
    Incomplete,
    /// Tower knows none for the language.
    Unknown,
}

/// How many completions the editor gets at most.
const MOST_COMPLETIONS: usize = 200;
/// How many problems of a file the editor gets at most.
const MOST_PROBLEMS: usize = 500;
/// How often Tower asks for a rename while the server gives none, and how long it waits.
const RENAME_TRIES: u32 = 5;
const RENAME_PAUSE: Duration = Duration::from_millis(200);

/// A file of a project as it stands in the editor, saved or not.
#[derive(Clone, Copy)]
pub struct Code<'a> {
    pub root: &'a Path,
    pub path: &'a Path,
    pub text: &'a str,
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

    /// Whether something can be said about a file of the project at `root`.
    pub fn support(&self, root: Option<&Path>, path: &Path) -> CodeSupport {
        let Some(kind) = Self::for_file(path) else {
            return CodeSupport::Unknown;
        };
        if self.is_ready(kind) {
            let running = root.and_then(|root| self.pool.running_client(kind, root));
            if running.is_some_and(|client| client.is_reading()) {
                CodeSupport::Reading
            } else {
                CodeSupport::Ready
            }
        } else if self.settings().enabled.contains(&kind) {
            CodeSupport::Incomplete
        } else {
            CodeSupport::Off
        }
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

    /// The running language server for a file of the project at `root`, if one is on.
    fn client_for(&self, root: &Path, path: &Path) -> Option<Arc<LspClient>> {
        let kind = Self::for_file(path).filter(|kind| self.is_ready(*kind))?;
        self.pool.client(kind, root)
    }

    /// What could stand at a place (spec 0045, V1). Nothing while the server reads the
    /// project: the user types on and would get an answer to something old.
    pub fn completions(&self, code: &Code, line: u32, column: u32) -> CodeCompletions {
        let answer = self
            .client_for(code.root, code.path)
            .filter(|client| !client.is_reading())
            .and_then(|client| {
                let method = "textDocument/completion";
                client
                    .ask(code.path, code.text, method, at(line, column))
                    .ok()
            });
        answer.map_or_else(CodeCompletions::default, |answer| {
            editing::completions(&answer, MOST_COMPLETIONS)
        })
    }

    /// More about a completion of the file (V2).
    pub fn completion_info(&self, root: &Path, path: &Path, raw: &str) -> CodeCompletionInfo {
        let answer = serde_json::from_str(raw).ok().and_then(|item: Value| {
            self.client_for(root, path)?
                .ask_plainly("completionItem/resolve", &item)
                .ok()
        });
        answer.as_ref().map_or_default(editing::completion_info)
    }

    /// What is wrong in a file (spec 0045, P1). Waits until the server has read the project
    /// and tells it first what others wrote meanwhile: a class Claude just added is no
    /// problem. `None` without a language server or an answer.
    pub fn problems(&self, code: &Code) -> Option<Vec<CodeProblem>> {
        let client = self.client_for(code.root, code.path)?;
        self.catch_up(code.root, code.path);
        let method = "textDocument/diagnostic";
        let answer = client.ask(code.path, code.text, method, json!({})).ok()?;
        Some(editing::problems(&answer, MOST_PROBLEMS))
    }

    /// The name at a place, if it can be renamed (U1).
    ///
    /// # Errors
    ///
    /// Fails if no language server runs or if it does not answer in time.
    pub fn name_at(
        &self,
        code: &Code,
        line: u32,
        column: u32,
    ) -> Result<Option<CodeName>, ClientError> {
        let client = self
            .client_for(code.root, code.path)
            .ok_or(ClientError::Gone)?;
        let method = "textDocument/prepareRename";
        match client.ask(code.path, code.text, method, at(line, column)) {
            Ok(answer) => {
                let name = editing::name(&answer, code.text);
                let is_rust = Self::for_file(code.path) == Some(LanguageServerKind::Rust);
                Ok(if is_rust {
                    name.map(|name| editing::with_lifetime_sign(name, code.text))
                } else {
                    name
                })
            }
            // Some servers refuse where there is no name.
            Err(ClientError::Refused(_)) => Ok(None),
            Err(error) => Err(error),
        }
    }

    /// What has to change to rename the name at a place everywhere (U2). Tells the server
    /// first what others wrote meanwhile.
    ///
    /// # Errors
    ///
    /// Fails without a language server, without an answer, or with the reason why the name
    /// cannot be that.
    pub fn rename(
        &self,
        code: &Code,
        line: u32,
        column: u32,
        new_name: &str,
    ) -> Result<WorkspaceChange, ClientError> {
        let client = self
            .client_for(code.root, code.path)
            .ok_or(ClientError::Gone)?;
        self.catch_up(code.root, code.path);

        let mut params = at(line, column);
        params["newName"] = json!(new_name);
        for _ in 0..RENAME_TRIES {
            let answer = client.ask(code.path, code.text, "textDocument/rename", params.clone())?;
            let change = editing::workspace_change(&answer);
            if !change.edits.is_empty() {
                return Ok(change);
            }
            // The server may still read what it was told a moment ago.
            thread::sleep(RENAME_PAUSE);
        }
        Ok(WorkspaceChange::default())
    }

    /// Tells the language server of the file which files others wrote since the last time.
    pub fn catch_up(&self, root: &Path, path: &Path) {
        if let (Some(kind), Some(client)) = (Self::for_file(path), self.client_for(root, path)) {
            let _ = client.catch_up(ProjectFiles::read(root, kind.endings()));
        }
    }

    /// The language server for a file, by its ending, if Tower knows one.
    pub fn for_file(path: &Path) -> Option<LanguageServerKind> {
        let ending = path.extension()?.to_str()?.to_ascii_lowercase();
        LanguageServerKind::ALL
            .into_iter()
            .find(|kind| kind.endings().contains(&ending.as_str()))
    }
}

/// The parameters for a question about a place.
fn at(line: u32, column: u32) -> Value {
    json!({ "position": { "line": line, "character": column } })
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
