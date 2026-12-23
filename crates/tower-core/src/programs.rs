//! Starts programs of the user's desktop that live on after Tower, like the browser.

use std::io;
use std::path::PathBuf;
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
    find_program(name).is_some()
}

/// Where the program lies: the file itself if `name` has a folder, else the first file of
/// this name in the folders of `PATH`.
pub(crate) fn find_program(name: &str) -> Option<PathBuf> {
    if name.contains('/') {
        let path = PathBuf::from(name);

        return path.is_file().then_some(path);
    }

    let folders = std::env::var_os("PATH")?;

    std::env::split_paths(&folders)
        .map(|folder| folder.join(name))
        .find(|path| path.is_file())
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

    #[test]
    fn tells_where_a_program_lies_by_name_or_by_path() {
        let found = find_program("sh").unwrap();

        assert!(found.is_absolute());
        assert_eq!(find_program(&found.to_string_lossy()), Some(found));
        assert_eq!(find_program("/tower-test/no-such-program"), None);
    }
}
