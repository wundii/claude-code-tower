//! A real terminal for a session: Claude Code as the user knows it from a console, for all
//! that Tower does not draw itself (menus such as `/mcp` or `/plugin`). Behind traits, so
//! the sessions can be tested without it.

use std::io::{self, Read, Write};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};

use portable_pty::{Child, CommandBuilder, MasterPty, PtySize, native_pty_system};

use crate::claude_process::CONFIG_FOLDER_VARIABLE;

/// What a terminal is started for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TerminalLaunch {
    /// The project folder the session works in.
    pub folder: PathBuf,
    pub session_id: String,
    /// The session has a transcript already and goes on from it. Otherwise it begins.
    pub resume: bool,
    /// What Claude Code is to run first, e.g. `/mcp`.
    pub command: Option<String>,
    pub size: TerminalSize,
    /// The config folder of the session's account, handed over as `CLAUDE_CONFIG_DIR`.
    /// `None` for Claude Code's own folder.
    pub config_folder: Option<PathBuf>,
}

/// How many characters fit on the terminal's screen.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TerminalSize {
    pub rows: u16,
    pub columns: u16,
}

/// What comes from a terminal.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TerminalOutput {
    /// What the program wrote to the screen, as it came: text with control sequences, cut
    /// anywhere.
    Bytes(Vec<u8>),
    /// The program is gone. Nothing comes after this.
    Ended,
}

/// Receives the output of one terminal, from a thread of its own.
pub type OnTerminalOutput = Box<dyn FnMut(TerminalOutput) + Send>;

/// Starts terminals with Claude Code in them.
pub trait TerminalLauncher: Send + Sync {
    /// Starts Claude Code in a terminal. What it writes goes to `on_output`.
    ///
    /// # Errors
    ///
    /// Fails if the terminal or the program cannot be started.
    fn launch(
        &self,
        launch: &TerminalLaunch,
        on_output: OnTerminalOutput,
    ) -> io::Result<Box<dyn Terminal>>;
}

/// A running terminal. Dropping it ends the program in it.
pub trait Terminal: Send {
    /// Hands the program what the user typed.
    ///
    /// # Errors
    ///
    /// Fails if the program no longer takes input.
    fn write(&mut self, input: &[u8]) -> io::Result<()>;

    /// Tells the program that the screen has another size now.
    ///
    /// # Errors
    ///
    /// Fails if the terminal is gone.
    fn resize(&mut self, size: TerminalSize) -> io::Result<()>;
}

/// Starts the `claude` program found on the `PATH` in a pseudo-terminal.
#[derive(Debug, Clone, Copy, Default)]
pub struct ClaudeTerminal;

impl TerminalLauncher for ClaudeTerminal {
    fn launch(
        &self,
        launch: &TerminalLaunch,
        mut on_output: OnTerminalOutput,
    ) -> io::Result<Box<dyn Terminal>> {
        let pair = native_pty_system()
            .openpty(pty_size(launch.size))
            .map_err(io::Error::other)?;

        let mut command = CommandBuilder::new("claude");
        command.arg(if launch.resume {
            "--resume"
        } else {
            "--session-id"
        });
        command.arg(&launch.session_id);
        if let Some(first) = &launch.command {
            command.arg(first);
        }
        command.cwd(&launch.folder);
        command.env("TERM", "xterm-256color");
        if let Some(config_folder) = &launch.config_folder {
            command.env(CONFIG_FOLDER_VARIABLE, config_folder);
        }

        let child = pair
            .slave
            .spawn_command(command)
            .map_err(io::Error::other)?;
        // Only the program holds the other end now: when it ends, reading ends.
        drop(pair.slave);

        let mut output = pair.master.try_clone_reader().map_err(io::Error::other)?;
        let input = pair.master.take_writer().map_err(io::Error::other)?;

        std::thread::Builder::new()
            .name("claude-terminal".to_string())
            .spawn(move || {
                let mut buffer = [0_u8; 8192];
                loop {
                    match output.read(&mut buffer) {
                        Ok(0) | Err(_) => break,
                        Ok(count) => on_output(TerminalOutput::Bytes(buffer[..count].to_vec())),
                    }
                }
                on_output(TerminalOutput::Ended);
            })?;

        Ok(Box::new(RunningTerminal {
            master: pair.master,
            input,
            child,
        }))
    }
}

fn pty_size(size: TerminalSize) -> PtySize {
    PtySize {
        rows: size.rows.max(1),
        cols: size.columns.max(1),
        pixel_width: 0,
        pixel_height: 0,
    }
}

struct RunningTerminal {
    master: Box<dyn MasterPty + Send>,
    input: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

impl Terminal for RunningTerminal {
    fn write(&mut self, input: &[u8]) -> io::Result<()> {
        self.input.write_all(input)?;
        self.input.flush()
    }

    fn resize(&mut self, size: TerminalSize) -> io::Result<()> {
        self.master.resize(pty_size(size)).map_err(io::Error::other)
    }
}

impl Drop for RunningTerminal {
    fn drop(&mut self) {
        // The program may be gone already.
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Starts no terminals: for where Tower runs without one.
#[derive(Debug, Clone, Copy, Default)]
pub struct NoTerminals;

impl TerminalLauncher for NoTerminals {
    fn launch(
        &self,
        _launch: &TerminalLaunch,
        _on_output: OnTerminalOutput,
    ) -> io::Result<Box<dyn Terminal>> {
        Err(io::Error::other("there is no terminal here"))
    }
}

/// Terminals that only remember what was done with them, for tests and the example data.
#[derive(Default)]
pub struct FakeTerminals {
    state: Arc<Mutex<FakeState>>,
}

#[derive(Default)]
struct FakeState {
    launches: Vec<TerminalLaunch>,
    written: Vec<u8>,
    sizes: Vec<TerminalSize>,
    on_output: Option<OnTerminalOutput>,
    refuses: bool,
    running: bool,
}

impl FakeTerminals {
    /// From now on no terminal can be started.
    pub fn refuse_to_start(&self) {
        self.lock().refuses = true;
    }

    pub fn launches(&self) -> Vec<TerminalLaunch> {
        self.lock().launches.clone()
    }

    /// All that was typed into the terminals, as text.
    pub fn written(&self) -> String {
        String::from_utf8_lossy(&self.lock().written).into_owned()
    }

    pub fn sizes(&self) -> Vec<TerminalSize> {
        self.lock().sizes.clone()
    }

    /// Whether a terminal is running: started and not dropped.
    pub fn running(&self) -> bool {
        self.lock().running
    }

    /// The program in the last terminal writes this to its screen.
    pub fn print(&self, text: &str) {
        self.output(TerminalOutput::Bytes(text.as_bytes().to_vec()));
    }

    /// The program in the last terminal ends by itself.
    pub fn end(&self) {
        self.output(TerminalOutput::Ended);
    }

    fn output(&self, output: TerminalOutput) {
        // Not while the state is locked: the receiver may start a terminal in turn.
        let taken = self.lock().on_output.take();
        if let Some(mut on_output) = taken {
            on_output(output);
            let mut state = self.lock();
            if state.on_output.is_none() {
                state.on_output = Some(on_output);
            }
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, FakeState> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl TerminalLauncher for FakeTerminals {
    fn launch(
        &self,
        launch: &TerminalLaunch,
        on_output: OnTerminalOutput,
    ) -> io::Result<Box<dyn Terminal>> {
        let mut state = self.lock();
        if state.refuses {
            return Err(io::Error::other("no terminal"));
        }
        state.launches.push(launch.clone());
        state.on_output = Some(on_output);
        state.running = true;

        Ok(Box::new(FakeTerminal {
            state: self.state.clone(),
        }))
    }
}

struct FakeTerminal {
    state: Arc<Mutex<FakeState>>,
}

impl FakeTerminal {
    fn lock(&self) -> std::sync::MutexGuard<'_, FakeState> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl Terminal for FakeTerminal {
    fn write(&mut self, input: &[u8]) -> io::Result<()> {
        self.lock().written.extend_from_slice(input);
        Ok(())
    }

    fn resize(&mut self, size: TerminalSize) -> io::Result<()> {
        self.lock().sizes.push(size);
        Ok(())
    }
}

impl Drop for FakeTerminal {
    fn drop(&mut self) {
        self.lock().running = false;
    }
}
