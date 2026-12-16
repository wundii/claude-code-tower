//! What the core does with the sources of a session (spec 0029): reads them, opens the
//! folder of one and saves a copy of one. Tower deletes none of them.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use super::Core;
use crate::environment::Environment;
use crate::session::SessionPlace;
use crate::sources::{Places, SessionSources};

/// Where temporary files lie on every Linux, besides what `TMPDIR` names.
const TEMPORARY_FOLDERS: [&str; 2] = ["/tmp", "/var/tmp"];

impl Core {
    /// What a session and its subagents searched and fetched on the web, downloaded and made
    /// of it. `None` if Tower has no such session.
    pub fn session_sources(&self, session_id: &str) -> Option<SessionSources> {
        let place = self.session_place(session_id)?;
        let places = Places {
            folder: place.folder,
            home: self.home.clone(),
            temporary: self.temporary.clone(),
        };

        Some(place.transcripts.sources(&places, session_id))
    }

    /// What Claude got from a search or fetch of the session or one of its subagents. `None`
    /// if there is no such call.
    pub fn received_from_web(&self, session_id: &str, tool_id: &str) -> Option<String> {
        let place = self.session_place(session_id)?;

        place
            .transcripts
            .received(&place.folder, session_id, tool_id)
    }

    /// The folder an open session works in.
    pub fn session_folder(&self, session_id: &str) -> Option<PathBuf> {
        self.session_place(session_id).map(|place| place.folder)
    }

    fn session_place(&self, session_id: &str) -> Option<SessionPlace> {
        self.sessions
            .places()
            .into_iter()
            .find(|place| place.session_id == session_id)
    }

    /// Opens the folder a file of the session's sources lies in, in the program the desktop
    /// has for folders.
    ///
    /// # Errors
    ///
    /// Fails if the file is none of the session's sources, if its folder is gone, or if the
    /// desktop cannot open it.
    pub fn open_source_folder(&self, session_id: &str, path: &str) -> io::Result<()> {
        let file = self.source_file(session_id, path)?;
        let folder = file
            .parent()
            .filter(|folder| self.file_system.is_folder(folder))
            .ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))?;

        self.links.open_with_desktop(&folder.to_string_lossy())
    }

    /// Writes a copy of a file of the session's sources to `target`.
    ///
    /// # Errors
    ///
    /// Fails if the file is none of the session's sources, or if it cannot be copied.
    pub fn save_source_copy(&self, session_id: &str, path: &str, target: &Path) -> io::Result<()> {
        let file = self.source_file(session_id, path)?;
        // Copying a file onto itself would empty it.
        if target.canonicalize().ok() == file.canonicalize().ok() {
            return Ok(());
        }

        fs::copy(file, target).map(|_| ())
    }

    /// The path, if it is a file among the session's sources: only those are opened or
    /// copied, not whatever the UI names.
    fn source_file(&self, session_id: &str, path: &str) -> io::Result<PathBuf> {
        let sources = self
            .session_sources(session_id)
            .ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))?;
        let known = sources
            .downloads
            .iter()
            .chain(&sources.derived)
            .flat_map(|file| &file.files)
            .any(|file| file.path == path);

        if known {
            Ok(PathBuf::from(path))
        } else {
            Err(io::Error::from(io::ErrorKind::PermissionDenied))
        }
    }
}

/// The folders for temporary files: `/tmp`, `/var/tmp` and what `TMPDIR` names.
pub(super) fn temporary_folders(environment: &dyn Environment) -> Vec<PathBuf> {
    let mut folders: Vec<PathBuf> = TEMPORARY_FOLDERS.iter().map(PathBuf::from).collect();
    if let Some(own) = environment.variable("TMPDIR").map(PathBuf::from)
        && !own.as_os_str().is_empty()
        && !folders.contains(&own)
    {
        folders.push(own);
    }

    folders
}
