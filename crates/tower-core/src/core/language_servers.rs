//! Language servers through the core's front door (spec 0035, E1 to E5).

use std::fs;
use std::path::{Path, PathBuf};

use super::Core;
use crate::language_servers::{
    CodePlace, CodeToken, InstallError, LanguageServerKind, LanguageServerState, LanguageServers,
};

impl Core {
    /// Every language server Tower knows, with what the user set and what is on the disk.
    pub fn language_servers(&self) -> Vec<LanguageServerState> {
        self.language_servers.list()
    }

    /// Switches a language server on, loading its program first if it is not there. Tells
    /// `on_progress` how far the loading is, in percent.
    ///
    /// # Errors
    ///
    /// Fails if a program is being loaded already, if the user cancels, if it does not
    /// arrive whole, or if the setting cannot be written down.
    pub fn enable_language_server(
        &self,
        kind: LanguageServerKind,
        on_progress: &dyn Fn(u32),
    ) -> Result<Vec<LanguageServerState>, InstallError> {
        self.language_servers.enable(kind, on_progress)?;
        Ok(self.language_servers())
    }

    /// Switches a language server off. Its program stays on the disk.
    ///
    /// # Errors
    ///
    /// Fails if the setting cannot be written down.
    pub fn disable_language_server(
        &self,
        kind: LanguageServerKind,
    ) -> Result<Vec<LanguageServerState>, InstallError> {
        self.language_servers.disable(kind)?;
        Ok(self.language_servers())
    }

    /// Puts the program a language server needs on the computer, e.g. cargo for
    /// rust-analyzer (spec 0036, R6). Tells `on_progress` how far the loading of its
    /// installer is, in percent; at 100 the installer runs.
    ///
    /// # Errors
    ///
    /// Fails if a program is being loaded already, if the user cancels, if the installer
    /// does not arrive whole or does not get through.
    pub fn install_missing_program(
        &self,
        kind: LanguageServerKind,
        on_progress: &dyn Fn(u32),
    ) -> Result<Vec<LanguageServerState>, InstallError> {
        self.language_servers.install_missing(kind, on_progress)?;
        Ok(self.language_servers())
    }

    /// Stops loading the program of a language server, if it is under way.
    pub fn cancel_language_server(&self) {
        self.language_servers.cancel();
    }

    /// Removes the program of a language server and switches it off.
    ///
    /// # Errors
    ///
    /// Fails if its folder cannot be removed or the setting cannot be written down.
    pub fn remove_language_server(
        &self,
        kind: LanguageServerKind,
    ) -> Result<Vec<LanguageServerState>, InstallError> {
        self.language_servers.remove(kind)?;
        Ok(self.language_servers())
    }
}

impl Core {
    /// The project folder a file lies in: the deepest one, if several hold it.
    pub(super) fn project_root_of(&self, path: &Path) -> Option<PathBuf> {
        self.projects()
            .into_iter()
            .map(|project| PathBuf::from(project.path))
            .filter(|root| path.starts_with(root))
            .max_by_key(|root| root.components().count())
    }

    /// The colours of the names in a file of a project, from its language server (spec
    /// 0035, F1). `None` where no language server is on, for files outside of projects, or
    /// without an answer: then highlight.js colours alone.
    pub fn code_tokens(&self, path: &str) -> Option<Vec<CodeToken>> {
        let path = Path::new(path);
        let root = self.project_root_of(path)?;
        LanguageServers::for_file(path)?;
        let text = fs::read_to_string(path).ok()?;
        self.language_servers.tokens(&root, path, &text)
    }

    /// Where the name at a place of a file of a project is defined (spec 0035, S1 to S5).
    /// Empty without a language server, outside of projects or without an answer.
    pub fn code_definitions(&self, path: &str, line: u32, column: u32) -> Vec<CodePlace> {
        let path = Path::new(path);
        let Some(root) = self.project_root_of(path) else {
            return Vec::new();
        };
        let Ok(text) = fs::read_to_string(path) else {
            return Vec::new();
        };
        self.language_servers
            .definitions(&root, path, &text, line, column)
    }
}
