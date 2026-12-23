//! The running language servers: one process per project and language, started when a file
//! of it is shown and ended when it has not been needed for a while (spec 0035, L3 to L5).

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};
use std::thread;
use std::time::{Duration, Instant};

use super::catalog::LanguageServerKind;
use super::client::{LspClient, Talk};
use super::disk::ProjectFiles;

/// How long a language server runs without being needed (spec 0035, L4). To be set more
/// exactly later.
pub const IDLE_TIME: Duration = Duration::from_mins(15);
/// How many language servers run at most at once (L4).
pub const MOST_RUNNING: usize = 3;
/// How often Tower starts one for a project again after it ended by itself (L5).
pub const MOST_STARTS: u32 = 3;
/// How often Tower looks for language servers that are not needed any more.
const SWEEP_TIME: Duration = Duration::from_secs(60);

/// Starts the program of a language server for a project.
pub trait Starter: Send + Sync {
    /// # Errors
    ///
    /// Fails with what went wrong if the server does not start or answer.
    fn start(&self, kind: LanguageServerKind, root: &Path) -> Result<Running, String>;
}

/// A started language server.
pub struct Running {
    pub client: Arc<LspClient>,
    /// The process, if Tower started one; ended with the server.
    pub process: Option<Child>,
}

impl Drop for Running {
    fn drop(&mut self) {
        self.client.shut_down();
        if let Some(process) = &mut self.process {
            let _ = process.kill();
            let _ = process.wait();
        }
    }
}

struct Entry {
    running: Running,
    used: Instant,
}

type Key = (PathBuf, LanguageServerKind);

#[derive(Default)]
struct State {
    running: HashMap<Key, Entry>,
    starts: HashMap<Key, u32>,
    /// Why a language server stopped working, by kind, until it works again.
    problems: HashMap<LanguageServerKind, String>,
    sweeping: bool,
}

/// The running language servers of this Tower.
pub struct Pool {
    starter: Box<dyn Starter>,
    state: Arc<Mutex<State>>,
}

fn lock(state: &Mutex<State>) -> MutexGuard<'_, State> {
    state.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Pool {
    pub fn new(starter: Box<dyn Starter>) -> Self {
        Self {
            starter,
            state: Arc::default(),
        }
    }

    /// The language server of `kind` for the project at `root`, started if it is not
    /// running. `None` if it does not start or ended too often.
    pub fn client(&self, kind: LanguageServerKind, root: &Path) -> Option<Arc<LspClient>> {
        let key = (root.to_path_buf(), kind);
        {
            let mut state = lock(&self.state);
            sweep(&mut state, Instant::now());
            if let Some(entry) = state.running.get_mut(&key) {
                if entry.running.client.is_alive() {
                    entry.used = Instant::now();
                    return Some(entry.running.client.clone());
                }
                let said = entry.running.client.said();
                state.running.remove(&key);
                state.problems.insert(kind, said);
            }
            if state.starts.get(&key).copied().unwrap_or(0) >= MOST_STARTS {
                return None;
            }
            *state.starts.entry(key.clone()).or_default() += 1;
            make_room(&mut state);
        }

        // Starting takes a moment; others may ask meanwhile.
        let started = self.starter.start(kind, root);
        let mut state = lock(&self.state);
        match started {
            Ok(running) => {
                let client = running.client.clone();
                state.problems.remove(&kind);
                state.running.insert(
                    key,
                    Entry {
                        running,
                        used: Instant::now(),
                    },
                );
                drop(state);
                self.sweep_now_and_then();
                Some(client)
            }
            Err(problem) => {
                state.problems.insert(kind, problem);
                None
            }
        }
    }

    /// The language server of `kind` for the project at `root`, if it is running.
    pub fn running_client(&self, kind: LanguageServerKind, root: &Path) -> Option<Arc<LspClient>> {
        let key = (root.to_path_buf(), kind);
        let state = lock(&self.state);
        state
            .running
            .get(&key)
            .map(|entry| entry.running.client.clone())
    }

    /// Ends every language server of `kind` (spec 0035, E4), and forgets how often they
    /// started.
    pub fn stop(&self, kind: LanguageServerKind) {
        let mut state = lock(&self.state);
        state.running.retain(|(_, one), _| *one != kind);
        state.starts.retain(|(_, one), _| *one != kind);
        state.problems.remove(&kind);
    }

    /// Why a language server of `kind` stopped working, if it did.
    pub fn problem(&self, kind: LanguageServerKind) -> Option<String> {
        lock(&self.state).problems.get(&kind).cloned()
    }

    /// How many language servers run.
    #[cfg(test)]
    pub fn running(&self) -> usize {
        lock(&self.state).running.len()
    }

    /// Looks every minute for language servers that are not needed any more, on a thread
    /// that ends with the pool.
    fn sweep_now_and_then(&self) {
        let mut state = lock(&self.state);
        if state.sweeping {
            return;
        }
        state.sweeping = true;
        let weak: Weak<Mutex<State>> = Arc::downgrade(&self.state);
        thread::spawn(move || {
            loop {
                thread::sleep(SWEEP_TIME);
                let Some(state) = weak.upgrade() else { return };
                sweep(&mut lock(&state), Instant::now());
            }
        });
    }

    #[cfg(test)]
    pub fn sweep_at(&self, now: Instant) {
        sweep(&mut lock(&self.state), now);
    }
}

/// Ends the language servers that were not needed for `IDLE_TIME`.
fn sweep(state: &mut State, now: Instant) {
    state
        .running
        .retain(|_, entry| now.saturating_duration_since(entry.used) < IDLE_TIME);
}

/// Ends the one needed longest ago while `MOST_RUNNING` run.
fn make_room(state: &mut State) {
    while state.running.len() >= MOST_RUNNING {
        let oldest = state
            .running
            .iter()
            .min_by_key(|(_, entry)| entry.used)
            .map(|(key, _)| key.clone());
        match oldest {
            Some(key) => state.running.remove(&key),
            None => return,
        };
    }
}

/// Starts the real programs.
pub struct ProgramStarter {
    /// The program of a kind, if it is there and switched on.
    pub program: Box<dyn Fn(LanguageServerKind) -> Option<PathBuf> + Send + Sync>,
    /// Tower's own settings for the language servers (`XDG_CONFIG_HOME` of the process).
    pub config_home: PathBuf,
}

impl Starter for ProgramStarter {
    fn start(&self, kind: LanguageServerKind, root: &Path) -> Result<Running, String> {
        let program = (self.program)(kind).ok_or_else(|| "not installed".to_string())?;
        write_settings(kind, &self.config_home).map_err(|error| error.to_string())?;
        let mut command = Command::new(&program);
        if let Some(path) = super::search_path() {
            command.env("PATH", path);
        }
        let mut process = command
            .args(kind.arguments())
            .current_dir(root)
            .env("XDG_CONFIG_HOME", &self.config_home)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|error| error.to_string())?;
        let (Some(input), Some(output), Some(errors)) = (
            process.stdin.take(),
            process.stdout.take(),
            process.stderr.take(),
        ) else {
            let _ = process.kill();
            return Err("no pipes".to_string());
        };

        let talk = Talk {
            settings: kind.settings(),
            reports_status: kind.reports_status(),
        };
        match LspClient::connect(output, input, root, &talk) {
            Ok(client) => {
                client.listen_to(errors);
                client.remember_files(ProjectFiles::read(root, kind.endings()));
                Ok(Running {
                    client: Arc::new(client),
                    process: Some(process),
                })
            }
            Err(error) => {
                let _ = process.kill();
                let _ = process.wait();
                Err(format!("{error:?}"))
            }
        }
    }
}

/// Tower's settings for a language server, in a folder of Tower, never in the project
/// (ADR 0022). `PHPantom` gives all colours only with `mode = "full"`.
fn write_settings(kind: LanguageServerKind, config_home: &Path) -> std::io::Result<()> {
    match kind {
        LanguageServerKind::Php => {
            let folder = config_home.join("phpantom_lsp");
            std::fs::create_dir_all(&folder)?;
            std::fs::write(
                folder.join(".phpantom.toml"),
                "# Written by Tower (spec 0035).\n[semantic-tokens]\nmode = \"full\"\n",
            )
        }
        LanguageServerKind::Rust => Ok(()),
    }
}
