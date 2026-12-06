//! One command of Claude Code asked outside of any session, e.g. `/usage`: a process of its
//! own starts, prints the answer and ends. It leaves no session behind.

use std::io::{self, Read};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use crate::claude_process::CONFIG_FOLDER_VARIABLE;

/// What Claude Code is asked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Question {
    /// The folder the process runs in. It should be one that is no project: Claude Code
    /// notes every folder it ran in below its config folder.
    pub folder: PathBuf,
    /// The config folder of the account that is asked, handed over as `CLAUDE_CONFIG_DIR`.
    /// `None` for Claude Code's own folder.
    pub config_folder: Option<PathBuf>,
    /// A command Claude Code answers by itself, without its model, e.g. `/usage`.
    pub command: String,
}

/// Longer than this no answer takes; `/usage` comes within a few seconds. A process that
/// hangs is ended then.
const ANSWER_TIMEOUT: Duration = Duration::from_secs(30);

/// The arguments that make Claude Code answer one command and end.
fn arguments(command: &str) -> [&str; 4] {
    [
        "-p",
        command,
        // No transcript is written, so the question is no session that could be taken up.
        "--no-session-persistence",
        // Without the user's hooks, plugins and MCP servers: they have nothing to do with
        // the question and would only make it slow. The sign-in works as always.
        "--safe-mode",
    ]
}

/// Starts `claude` from the `PATH` with the question and waits for what it prints.
///
/// # Errors
///
/// Fails if the folder cannot be made, the process cannot be started, its output cannot be
/// read, or it does not answer in time.
pub fn ask(question: &Question) -> io::Result<String> {
    std::fs::create_dir_all(&question.folder)?;

    let mut command = Command::new("claude");
    if let Some(config_folder) = &question.config_folder {
        command.env(CONFIG_FOLDER_VARIABLE, config_folder);
    }

    let mut child = command
        .args(arguments(&question.command))
        .current_dir(&question.folder)
        // Claude Code waits some seconds for input that is still open.
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;

    let answer = answer_of(&mut child);
    // The process may be gone already; then there is nothing left to end.
    let _ = child.kill();
    let _ = child.wait();

    answer
}

/// Reads all the process prints, from a thread of its own, so the wait can end in time.
fn answer_of(child: &mut Child) -> io::Result<String> {
    let mut output = child
        .stdout
        .take()
        .ok_or_else(|| io::Error::other("the process has no output"))?;
    let (sender, receiver) = mpsc::channel();

    std::thread::Builder::new()
        .name("claude-answer".to_string())
        .spawn(move || {
            let mut text = String::new();
            let read = output.read_to_string(&mut text).map(|_| text);
            // Nobody listens any more after the timeout.
            let _ = sender.send(read);
        })?;

    receiver.recv_timeout(ANSWER_TIMEOUT).unwrap_or_else(|_| {
        Err(io::Error::new(
            io::ErrorKind::TimedOut,
            "claude did not answer in time",
        ))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_command_is_asked_in_print_mode_without_a_session_and_without_customizations() {
        assert_eq!(
            arguments("/usage"),
            ["-p", "/usage", "--no-session-persistence", "--safe-mode"]
        );
    }
}
