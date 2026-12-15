//! Starts programs of the user's desktop that live on after Tower, like the browser.

use std::io;
use std::process::{Command, Stdio};
use std::sync::{Mutex, PoisonError};

/// The programs of the desktop. Behind a trait so tests start none.
pub trait Programs: Send + Sync {
    /// Whether the system finds a program of this name.
    fn has(&self, name: &str) -> bool;

    /// Starts the program. Nothing of it is read or waited for.
    ///
    /// # Errors
    ///
    /// Fails if the program cannot be started.
    fn start(&self, name: &str, arguments: &[String]) -> io::Result<()>;
}

/// Whether the system finds a program of this name.
pub(crate) fn has_program(name: &str) -> bool {
    std::env::var_os("PATH")
        .is_some_and(|path| std::env::split_paths(&path).any(|folder| folder.join(name).is_file()))
}

/// The programs on this machine.
#[derive(Debug, Clone, Copy, Default)]
pub struct LocalPrograms;

impl Programs for LocalPrograms {
    fn has(&self, name: &str) -> bool {
        has_program(name)
    }

    fn start(&self, name: &str, arguments: &[String]) -> io::Result<()> {
        Command::new(name)
            .args(arguments)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map(|_| ())
    }
}

/// Starts nothing and remembers what would have been started, for tests and example data.
#[derive(Debug, Default)]
pub struct RecordingPrograms {
    installed: Vec<String>,
    started: Mutex<Vec<String>>,
}

impl RecordingPrograms {
    /// A system that has these programs. Starting any other one fails.
    #[must_use]
    pub fn with(installed: &[&str]) -> Self {
        Self {
            installed: installed.iter().map(ToString::to_string).collect(),
            started: Mutex::default(),
        }
    }

    /// Every start so far: the program and its arguments, with blanks between them.
    pub fn started(&self) -> Vec<String> {
        self.started
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

impl Programs for RecordingPrograms {
    fn has(&self, name: &str) -> bool {
        self.installed.iter().any(|installed| installed == name)
    }

    fn start(&self, name: &str, arguments: &[String]) -> io::Result<()> {
        if !self.has(name) {
            return Err(io::Error::new(io::ErrorKind::NotFound, "no such program"));
        }

        self.started
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(format!("{name} {}", arguments.join(" ")));
        Ok(())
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
}
