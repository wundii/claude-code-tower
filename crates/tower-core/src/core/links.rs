//! What the core does for links: it checks what is to be opened and hands it to the browser
//! the user set.

use std::io;
use std::path::Path;

use super::Core;
use crate::browser::{LinkSettings, LinkSettingsError, LinkSetup};
use crate::links;
use crate::text_documents::{self, Places, TextDocument};

impl Core {
    /// The browsers and profiles a link can open in, and what is set.
    pub fn link_setup(&self) -> LinkSetup {
        self.links.setup()
    }

    /// Sets how links open from now on.
    ///
    /// # Errors
    ///
    /// Fails if a domain is none or the settings cannot be written down.
    pub fn set_links(&self, settings: LinkSettings) -> Result<(), LinkSettingsError> {
        self.links.set(settings)
    }

    /// Opens an address on the web in the user's browser, and a file a `file://` address
    /// names in the program the desktop has for it.
    ///
    /// # Errors
    ///
    /// Fails if the address is none of the two, if the file is not there or is a program, or
    /// if the desktop cannot open it.
    pub fn open_link(&self, address: &str) -> io::Result<()> {
        if let Some(file) = links::file_of(address) {
            links::check_file(&file)?;
            return self.links.open_with_desktop(&file.to_string_lossy());
        }

        links::check_link(address)?;
        self.links.open(address)
    }

    /// Opens a terminal of the desktop in the folder of a project.
    ///
    /// # Errors
    ///
    /// Fails if the folder is no project or is gone, or if no terminal can be started.
    pub fn open_project_terminal(&self, folder: &Path) -> io::Result<()> {
        let known = self
            .projects()
            .iter()
            .any(|project| Path::new(&project.path) == folder && !project.folder_missing);
        if !known {
            return Err(io::Error::from(io::ErrorKind::NotFound));
        }

        self.links.open_terminal_in(folder)
    }

    /// Those of the names from the text of an answer that are a page, a PDF or a Markdown
    /// file and there as
    /// a file (spec 0042, DT2). A name without a root is looked for in the folder.
    pub fn text_documents(&self, folder: Option<&Path>, names: &[String]) -> Vec<TextDocument> {
        let places = Places {
            file_system: self.file_system.as_ref(),
            folder,
            home: self.home.as_deref(),
        };

        text_documents::find(&places, names)
    }

    /// Opens a page a session wrote in the user's browser.
    ///
    /// # Errors
    ///
    /// Fails if the path is none of a page, if there is no such file, or if the browser
    /// cannot be started.
    pub fn open_page(&self, path: &str) -> io::Result<()> {
        links::check_page(path)?;
        self.links.open(path)
    }
}
