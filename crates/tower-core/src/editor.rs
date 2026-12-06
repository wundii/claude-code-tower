//! Opens a file in the user's editor, so they can go on there with what they looked at in
//! Tower. The editor is `PhpStorm`: handed the project's folder and the file, it shows the file
//! in the window of that project, or opens the project first.

use std::io;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::Mutex;

use serde::Serialize;
use specta::Type;

/// The program that starts `PhpStorm`, as its installer puts it on the path.
const PROGRAM: &str = "phpstorm";

/// Starts the editor. Behind a trait so tests start no program.
pub trait Editor: Send + Sync {
    /// Shows the file in the editor, in the project's window if a project is given.
    ///
    /// # Errors
    ///
    /// Fails if the editor cannot be started.
    fn open(&self, project: Option<&Path>, file: &Path) -> io::Result<()>;
}

/// Why a file could not be opened in the editor.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum EditorError {
    /// The editor could not be started; `reason` is what the system said.
    NotStarted { reason: String },
}

/// `PhpStorm` on this machine.
#[derive(Debug, Clone, Copy, Default)]
pub struct PhpStorm;

impl Editor for PhpStorm {
    fn open(&self, project: Option<&Path>, file: &Path) -> io::Result<()> {
        let mut command = Command::new(PROGRAM);
        if let Some(project) = project {
            command.arg(project);
        }

        // The editor lives on after Tower; nothing of it is read or waited for.
        command
            .arg(file)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map(|_| ())
    }
}

/// Starts nothing and remembers what would have been opened, for tests and example data.
#[derive(Debug, Default)]
pub struct RecordingEditor {
    opened: Mutex<Vec<(Option<String>, String)>>,
    missing: bool,
}

impl RecordingEditor {
    /// An editor that is not installed: every start fails.
    #[must_use]
    pub fn missing() -> Self {
        Self {
            opened: Mutex::default(),
            missing: true,
        }
    }

    /// The project and the file of every start so far.
    pub fn opened(&self) -> Vec<(Option<String>, String)> {
        self.opened
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .clone()
    }
}

impl Editor for RecordingEditor {
    fn open(&self, project: Option<&Path>, file: &Path) -> io::Result<()> {
        if self.missing {
            return Err(io::Error::new(io::ErrorKind::NotFound, "no such program"));
        }

        self.opened
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .push((
                project.map(|project| project.to_string_lossy().into_owned()),
                file.to_string_lossy().into_owned(),
            ));
        Ok(())
    }
}
