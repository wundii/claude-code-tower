//! The process of Claude Code that carries one session (ADR 0003), behind traits, so the
//! sessions can be tested without it.

use std::io::{self, BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};

use crate::claude_question::{self, Question};
use crate::claude_stream;
use crate::session_details::PermissionMode;

/// What a process is started for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Launch {
    /// The project folder the session works in.
    pub folder: PathBuf,
    pub session_id: String,
    /// The session has a transcript already and goes on from it. Otherwise it begins.
    pub resume: bool,
    /// The config folder of the session's account, handed over as `CLAUDE_CONFIG_DIR`.
    /// `None` for Claude Code's own folder: the process then finds it as it always does.
    pub config_folder: Option<PathBuf>,
    /// The permission mode the process starts in. `None` leaves it to Claude Code's settings.
    pub permission_mode: Option<PermissionMode>,
    /// The model the process starts with, as `--model` takes it (`opus`, `claude-opus-5-5`).
    /// `None` leaves it to Claude Code's settings.
    pub model: Option<String>,
    /// What Claude Code adds to its system prompt. A conversation that goes on keeps the
    /// prompt it began with until it is compacted (`claude --help`, 2.1.358).
    pub added_prompt: Option<String>,
}

/// What comes from a process.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Output {
    /// One line the process printed.
    Line(String),
    /// The process is gone. Nothing comes after this.
    Ended,
}

/// Receives the output of one process, from a thread of its own.
pub type OnOutput = Box<dyn FnMut(Output) + Send>;

/// Starts processes of Claude Code.
pub trait ClaudeLauncher: Send + Sync {
    /// Starts a process in structured mode. Its output goes to `on_output`.
    ///
    /// # Errors
    ///
    /// Fails if the process cannot be started, e.g. because `claude` is not installed.
    fn launch(&self, launch: &Launch, on_output: OnOutput) -> io::Result<Box<dyn ClaudeProcess>>;

    /// Asks Claude Code one command outside of any session and gives what it prints. No
    /// session is left behind.
    ///
    /// # Errors
    ///
    /// Fails if the process cannot be started or does not answer in time.
    fn ask(&self, question: &Question) -> io::Result<String>;
}

/// A running process. Dropping it ends the process.
pub trait ClaudeProcess: Send {
    /// Hands the process one line of input.
    ///
    /// # Errors
    ///
    /// Fails if the process no longer takes input.
    fn send_line(&mut self, line: &str) -> io::Result<()>;
}

/// The environment variable that tells Claude Code which config folder, and with it which
/// account, to use.
pub const CONFIG_FOLDER_VARIABLE: &str = "CLAUDE_CONFIG_DIR";

/// Makes Claude Code say after each turn what the user may want to write next. It does so
/// only with the argument and the environment variable together
/// (`docs/documentations/claude-code-steuerung.md`).
const SUGGESTIONS_ARGUMENT: &str = "--prompt-suggestions";
const SUGGESTIONS_VARIABLE: &str = "CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION";

/// Makes Claude Code name the files that changed while a Bash command ran, in every permission
/// mode (<https://code.claude.com/docs/en/hooks#bash>).
const BASH_CHANGES_VARIABLE: &str = "CLAUDE_CODE_BASH_EDIT_DIFF";

/// Starts the `claude` program found on the `PATH`.
#[derive(Debug, Clone, Copy, Default)]
pub struct ClaudeCommand;

impl ClaudeLauncher for ClaudeCommand {
    fn launch(
        &self,
        launch: &Launch,
        mut on_output: OnOutput,
    ) -> io::Result<Box<dyn ClaudeProcess>> {
        let session = if launch.resume {
            "--resume"
        } else {
            "--session-id"
        };

        let mut command = Command::new("claude");
        if let Some(config_folder) = &launch.config_folder {
            command.env(CONFIG_FOLDER_VARIABLE, config_folder);
        }
        command.env(SUGGESTIONS_VARIABLE, "1");
        // Who set it for themselves, e.g. to turn it off, keeps it that way.
        if std::env::var_os(BASH_CHANGES_VARIABLE).is_none() {
            command.env(BASH_CHANGES_VARIABLE, "1");
        }

        let mut child = command
            .args([
                "-p",
                "--output-format",
                "stream-json",
                "--input-format",
                "stream-json",
            ])
            .args(["--verbose", "--include-partial-messages"])
            // Requests for permissions and Claude's questions come as lines and wait for Tower's
            // answer, instead of being refused.
            .args(["--permission-prompt-tool", "stdio"])
            .arg(SUGGESTIONS_ARGUMENT)
            .args([session, &launch.session_id])
            .args(mode_arguments(launch.permission_mode))
            .args(option_arguments("--model", launch.model.as_deref()))
            .args(option_arguments(
                "--append-system-prompt",
                launch.added_prompt.as_deref(),
            ))
            .current_dir(&launch.folder)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;

        let input = child
            .stdin
            .take()
            .ok_or_else(|| io::Error::other("the process has no input"))?;
        let output = child
            .stdout
            .take()
            .ok_or_else(|| io::Error::other("the process has no output"))?;

        std::thread::Builder::new()
            .name("claude-output".to_string())
            .spawn(move || {
                for line in BufReader::new(output).lines() {
                    match line {
                        Ok(line) => on_output(Output::Line(line)),
                        Err(_) => break,
                    }
                }
                on_output(Output::Ended);
            })?;

        let mut process = RunningClaude { child, input };
        // Before any message, so Tower is asked from the first tool on (ADR 0023).
        process.send_line(&claude_stream::hello_line())?;

        Ok(Box::new(process))
    }

    fn ask(&self, question: &Question) -> io::Result<String> {
        claude_question::ask(question)
    }
}

/// The arguments that start a process in the permission mode, if one is wanted.
fn mode_arguments(mode: Option<PermissionMode>) -> Vec<&'static str> {
    match mode {
        Some(mode) => vec!["--permission-mode", mode.name()],
        None => Vec::new(),
    }
}

/// An option with its value, if there is one.
fn option_arguments<'a>(option: &'a str, value: Option<&'a str>) -> Vec<&'a str> {
    match value {
        Some(value) => vec![option, value],
        None => Vec::new(),
    }
}

struct RunningClaude {
    child: Child,
    input: ChildStdin,
}

impl ClaudeProcess for RunningClaude {
    fn send_line(&mut self, line: &str) -> io::Result<()> {
        self.input.write_all(line.as_bytes())?;
        self.input.write_all(b"\n")?;
        self.input.flush()
    }
}

impl Drop for RunningClaude {
    fn drop(&mut self) {
        // The process may be gone already; then there is nothing left to end.
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_process_starts_in_the_permission_mode_that_is_wanted() {
        assert_eq!(
            mode_arguments(Some(PermissionMode::AcceptEdits)),
            ["--permission-mode", "acceptEdits"]
        );
    }

    #[test]
    fn without_a_wanted_permission_mode_claude_code_decides() {
        assert_eq!(mode_arguments(None), [] as [&str; 0]);
    }

    #[test]
    fn an_option_is_named_only_with_a_value() {
        assert_eq!(
            option_arguments("--append-system-prompt", Some("Draw.")),
            ["--append-system-prompt", "Draw."]
        );
        assert_eq!(option_arguments("--model", None), [] as [&str; 0]);
    }
}
