//! What the core does for links: it checks what is to be opened and hands it to the browser
//! the user set.

use std::io;

use super::Core;
use crate::browser::{LinkSettings, LinkSettingsError, LinkSetup};
use crate::links;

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

    /// Opens an address on the web in the user's browser.
    ///
    /// # Errors
    ///
    /// Fails if the address is none on the web, or if the browser cannot be started.
    pub fn open_link(&self, address: &str) -> io::Result<()> {
        links::check_link(address)?;
        self.links.open(address)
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
