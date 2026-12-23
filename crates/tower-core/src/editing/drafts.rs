//! Copies of what the user typed and Tower could not write into the file yet (spec 0044, A1
//! to A3), in Tower's own folder. They outlive a crash.

use std::fmt::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};

use super::document::DiskText;
use crate::file_system::FileSystem;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub path: PathBuf,
    /// What the user has in the editor.
    pub text: String,
    /// The text of the file it was made from.
    pub ancestor: String,
    pub crlf: bool,
}

impl Draft {
    pub fn known(&self) -> DiskText {
        DiskText {
            text: self.ancestor.clone(),
            crlf: self.crlf,
        }
    }
}

pub struct Drafts {
    file_system: Arc<dyn FileSystem>,
    folder: PathBuf,
}

impl Drafts {
    pub fn new(file_system: Arc<dyn FileSystem>, folder: PathBuf) -> Self {
        Self {
            file_system,
            folder,
        }
    }

    /// The file of the copy. Named after a sum of the path: that is short enough for any
    /// path and has no `/` in it.
    fn file(&self, path: &Path) -> PathBuf {
        let sum = Sha1::digest(path.to_string_lossy().as_bytes());
        let name = sum.iter().fold(String::new(), |mut name, byte| {
            // Writing into a text cannot fail.
            let _ = write!(name, "{byte:02x}");
            name
        });

        self.folder.join(format!("{name}.json"))
    }

    /// The copy for a file, if there is one that can be read.
    pub fn of(&self, path: &Path) -> Option<Draft> {
        let text = self.file_system.read_text(&self.file(path)).ok()??;

        serde_json::from_str::<Draft>(&text)
            .ok()
            .filter(|draft| draft.path == path)
    }

    pub fn keep(&self, draft: &Draft) -> std::io::Result<()> {
        let text = serde_json::to_string(draft)?;

        self.file_system.write_text(&self.file(&draft.path), &text)
    }

    pub fn forget(&self, path: &Path) -> std::io::Result<()> {
        self.file_system.remove(&self.file(path))
    }
}
