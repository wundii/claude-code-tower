//! The programs Tower asks for a token: `ssh` for GitLab, `gh` for GitHub (spec 0027, Z2 and
//! Z4). Behind a trait, so tests start none.

use std::collections::HashMap;
use std::io;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use crate::git_process::{self, GitEnding};

/// What a program gave back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToolRun {
    /// It ended in time and reported no error.
    pub succeeded: bool,
    pub stdout: String,
    pub stderr: String,
}

/// Starts programs that answer without asking anything.
pub trait Tools: Send + Sync {
    /// Runs the program with these arguments for at most `limit` and waits for it.
    ///
    /// # Errors
    ///
    /// Fails if the program cannot be started, for instance because it is not installed.
    fn run(&self, program: &str, arguments: &[String], limit: Duration) -> io::Result<ToolRun>;
}

/// The programs of this machine.
#[derive(Debug, Clone, Copy, Default)]
pub struct LocalTools;

impl Tools for LocalTools {
    fn run(&self, program: &str, arguments: &[String], limit: Duration) -> io::Result<ToolRun> {
        let ran = git_process::run_program(program, arguments, limit)?;
        Ok(ToolRun {
            succeeded: ran.ending == GitEnding::Succeeded,
            stdout: ran.stdout,
            stderr: ran.stderr,
        })
    }
}

/// Answers from a table, for tests and example data. A program with arguments it was not told
/// about is not installed.
#[derive(Debug, Default)]
pub struct ScriptedTools {
    runs: Mutex<HashMap<String, ToolRun>>,
    started: Mutex<Vec<String>>,
}

impl ScriptedTools {
    /// From now on this command line (program and arguments with blanks) answers so.
    pub fn answer(&self, command: &str, succeeded: bool, stdout: &str) {
        self.runs
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(
                command.to_string(),
                ToolRun {
                    succeeded,
                    stdout: stdout.to_string(),
                    stderr: if succeeded {
                        String::new()
                    } else {
                        stdout.to_string()
                    },
                },
            );
    }

    /// Every command line started so far, in order.
    pub fn started(&self) -> Vec<String> {
        self.started
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

impl Tools for ScriptedTools {
    fn run(&self, program: &str, arguments: &[String], _limit: Duration) -> io::Result<ToolRun> {
        let command = format!("{program} {}", arguments.join(" "));
        self.started
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(command.clone());

        self.runs
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(&command)
            .cloned()
            .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "no such program"))
    }
}
