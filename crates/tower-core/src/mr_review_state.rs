//! What Tower remembers of the user's own review of each merge request (spec 0027, R4, D6):
//! the head the user last reviewed and which files they marked as seen. Kept in a file of
//! Tower, not in the repository and not on the server.

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};

use crate::file_system::FileSystem;
use crate::forge::DraftComment;

/// The user's review of one merge request.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReviewMemory {
    /// The head of the merge request when the user last reviewed it (R4).
    #[serde(default)]
    pub(crate) reviewed_head: Option<String>,
    /// By path: the blob of the file when the user marked it as seen (D6). A file whose blob
    /// changed since is no longer seen.
    #[serde(default)]
    pub(crate) seen: BTreeMap<String, String>,
    /// The notes of others the user had read when last opening the merge request (E2).
    /// `None` until Tower first saw it.
    #[serde(default)]
    pub(crate) known_notes: Option<BTreeSet<String>>,
    /// The comments not yet sent (K3, K4), oldest first.
    #[serde(default)]
    pub(crate) draft: Vec<DraftComment>,
    /// How many comments were put into the draft so far; gives each its ID.
    #[serde(default)]
    pub(crate) drafted: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct KeptReviews {
    /// By project folder, then by number.
    #[serde(default)]
    projects: BTreeMap<String, BTreeMap<u32, ReviewMemory>>,
}

pub(crate) struct ReviewStateStore {
    file_system: Arc<dyn FileSystem>,
    file: PathBuf,
    kept: Mutex<KeptReviews>,
}

impl ReviewStateStore {
    pub(crate) fn load(file_system: Arc<dyn FileSystem>, file: PathBuf) -> Self {
        let kept = file_system
            .read_text(&file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self {
            file_system,
            file,
            kept: Mutex::new(kept),
        }
    }

    pub(crate) fn get(&self, project: &str, number: u32) -> ReviewMemory {
        self.lock()
            .projects
            .get(project)
            .and_then(|reviews| reviews.get(&number))
            .cloned()
            .unwrap_or_default()
    }

    /// Changes the review of one merge request and writes it, if it changed. A file that
    /// cannot be written loses the marks after a restart; that is no error for the user.
    pub(crate) fn change(&self, project: &str, number: u32, edit: impl FnOnce(&mut ReviewMemory)) {
        let mut kept = self.lock();
        let review = kept
            .projects
            .entry(project.to_string())
            .or_default()
            .entry(number)
            .or_default();
        let before = review.clone();
        edit(review);
        if *review == before {
            return;
        }
        if let Ok(text) = serde_json::to_string(&*kept) {
            self.file_system.write_text(&self.file, &text).ok();
        }
    }

    fn lock(&self) -> MutexGuard<'_, KeptReviews> {
        self.kept.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    #[test]
    fn what_is_kept_survives_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let file = PathBuf::from("/data/merge-request-reviews.json");
        let store = ReviewStateStore::load(files.clone(), file.clone());

        store.change("/work/tower", 482, |review| {
            review.reviewed_head = Some("head1".to_string());
            review
                .seen
                .insert("src/a.rs".to_string(), "blob1".to_string());
        });
        let again = ReviewStateStore::load(files, file);

        let review = again.get("/work/tower", 482);
        assert_eq!(review.reviewed_head.as_deref(), Some("head1"));
        assert_eq!(
            review.seen.get("src/a.rs").map(String::as_str),
            Some("blob1")
        );
        assert_eq!(again.get("/work/tower", 7), ReviewMemory::default());
    }
}
