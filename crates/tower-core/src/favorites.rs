//! Answers of Claude the user wants to find again (spec 0023). Tower keeps a copy of the
//! text in a file of its folder: Claude Code deletes old transcripts, the favorite stays.
//!
//! An answer has no id of its own in the conversation. A favorite is therefore known by its
//! session and its text: two answers with the same text in one session are one favorite.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::file_system::FileSystem;

/// An answer the user kept.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Favorite {
    pub session_id: String,
    /// The folder of the project the session belongs to.
    pub project_path: String,
    /// What the session was called when the answer was kept. `None` if it had no name yet.
    pub title: Option<String>,
    /// The account the session runs on.
    pub account: String,
    /// The whole answer, as Claude wrote it.
    pub text: String,
    /// When the user kept it, in seconds since 1970 (UTC).
    pub kept_seconds: u32,
    /// Pinned favorites stand above the others. Older files do not say it.
    #[serde(default)]
    pub pinned: bool,
}

impl Favorite {
    fn is(&self, session_id: &str, text: &str) -> bool {
        self.session_id == session_id && self.text.trim() == text.trim()
    }
}

/// Why a favorite could not be kept, removed or shown in its conversation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum FavoriteError {
    /// Tower has no such session.
    UnknownSession,
    /// The file of the favorites could not be written. Nothing has changed.
    Storage,
    /// The project of the session is no longer in Tower.
    ProjectGone,
    /// Claude Code has no transcript of the session any more.
    ConversationGone,
    /// The session runs outside Tower right now.
    RunningOutside,
}

/// The favorites while Tower runs. Every change is written to the file at once.
pub struct KeptFavorites {
    file_system: Arc<dyn FileSystem>,
    file: PathBuf,
    list: Mutex<Vec<Favorite>>,
}

impl KeptFavorites {
    /// Reads the favorites from the file. A missing or broken file means there are none.
    pub fn load(file_system: Arc<dyn FileSystem>, file: &Path) -> Self {
        let list = file_system
            .read_text(file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str::<Vec<Favorite>>(&text).ok())
            .unwrap_or_default();

        Self {
            file_system,
            file: file.to_path_buf(),
            list: Mutex::new(list),
        }
    }

    /// All favorites: the pinned ones first, and among each the one kept last first.
    pub fn list(&self) -> Vec<Favorite> {
        pinned_first(&self.lock())
    }

    /// Keeps the answer, unless it is kept already, and returns all favorites.
    ///
    /// # Errors
    ///
    /// Fails if the file cannot be written.
    pub fn add(&self, favorite: Favorite) -> Result<Vec<Favorite>, FavoriteError> {
        let mut list = self.lock();
        if list
            .iter()
            .any(|kept| kept.is(&favorite.session_id, &favorite.text))
        {
            return Ok(pinned_first(&list));
        }

        let mut changed = list.clone();
        changed.insert(0, favorite);
        self.keep(&mut list, changed)
    }

    /// Removes the answer, if it is kept, and returns the favorites that are left.
    ///
    /// # Errors
    ///
    /// Fails if the file cannot be written.
    pub fn remove(&self, session_id: &str, text: &str) -> Result<Vec<Favorite>, FavoriteError> {
        let mut list = self.lock();
        let mut changed = list.clone();
        changed.retain(|favorite| !favorite.is(session_id, text));

        self.keep(&mut list, changed)
    }

    /// Pins the answer, or no longer, and returns all favorites.
    ///
    /// # Errors
    ///
    /// Fails if the file cannot be written.
    pub fn pin(
        &self,
        session_id: &str,
        text: &str,
        pinned: bool,
    ) -> Result<Vec<Favorite>, FavoriteError> {
        let mut list = self.lock();
        let mut changed = list.clone();
        for favorite in &mut changed {
            if favorite.is(session_id, text) {
                favorite.pinned = pinned;
            }
        }

        self.keep(&mut list, changed)
    }

    /// Writes the changed list to the file and only then takes it over, so the list never
    /// says something the file does not.
    fn keep(
        &self,
        list: &mut Vec<Favorite>,
        changed: Vec<Favorite>,
    ) -> Result<Vec<Favorite>, FavoriteError> {
        let text = serde_json::to_string_pretty(&changed).map_err(|_| FavoriteError::Storage)?;
        self.file_system
            .write_text(&self.file, &text)
            .map_err(|_| FavoriteError::Storage)?;

        *list = changed;
        Ok(pinned_first(list))
    }

    fn lock(&self) -> MutexGuard<'_, Vec<Favorite>> {
        self.list.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The file keeps the order in which the answers were kept, so one that is no longer pinned
/// goes back to its place.
fn pinned_first(list: &[Favorite]) -> Vec<Favorite> {
    let mut sorted = list.to_vec();
    sorted.sort_by_key(|favorite| !favorite.pinned);
    sorted
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    const FILE: &str = "/home/me/.config/tower/favorites.json";

    fn kept(files: &Arc<MemoryFileSystem>) -> KeptFavorites {
        KeptFavorites::load(files.clone(), Path::new(FILE))
    }

    fn favorite(session_id: &str, text: &str) -> Favorite {
        Favorite {
            session_id: session_id.to_string(),
            project_path: "/work/tower".to_string(),
            title: None,
            account: "main".to_string(),
            text: text.to_string(),
            kept_seconds: 7,
            pinned: false,
        }
    }

    #[test]
    fn a_missing_or_broken_file_means_no_favorites() {
        let files = Arc::new(MemoryFileSystem::new());
        assert_eq!(kept(&files).list(), []);

        files.add_file(FILE, "not json");
        assert_eq!(kept(&files).list(), []);
    }

    #[test]
    fn the_favorite_kept_last_stands_first_also_after_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let favorites = kept(&files);
        favorites.add(favorite("a", "One.")).unwrap();
        favorites.add(favorite("b", "Two.")).unwrap();

        let expected = [favorite("b", "Two."), favorite("a", "One.")];
        assert_eq!(favorites.list(), expected);
        assert_eq!(kept(&files).list(), expected);
    }

    #[test]
    fn an_answer_is_kept_once_per_session() {
        let favorites = kept(&Arc::new(MemoryFileSystem::new()));
        favorites.add(favorite("a", "Done.")).unwrap();
        favorites.add(favorite("a", "Done.\n")).unwrap();

        let all = favorites.add(favorite("b", "Done.")).unwrap();

        assert_eq!(all, [favorite("b", "Done."), favorite("a", "Done.")]);
    }

    #[test]
    fn a_pinned_favorite_stands_first_until_it_is_pinned_no_longer() {
        let files = Arc::new(MemoryFileSystem::new());
        let favorites = kept(&files);
        for text in ["One.", "Two.", "Three."] {
            favorites.add(favorite("a", text)).unwrap();
        }
        let texts = |list: Vec<Favorite>| list.into_iter().map(|one| one.text).collect::<Vec<_>>();

        let pinned = favorites.pin("a", "One.", true).unwrap();
        assert_eq!(texts(pinned), ["One.", "Three.", "Two."]);
        assert_eq!(texts(kept(&files).list()), ["One.", "Three.", "Two."]);

        let loose = favorites.pin("a", "One.", false).unwrap();
        assert_eq!(texts(loose), ["Three.", "Two.", "One."]);
    }

    #[test]
    fn a_file_from_before_there_were_pins_is_read() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            FILE,
            r#"[{"sessionId":"a","projectPath":"/work/tower","title":null,"account":"main","text":"One.","keptSeconds":7}]"#,
        );

        assert_eq!(kept(&files).list(), [favorite("a", "One.")]);
    }

    #[test]
    fn only_the_removed_answer_goes() {
        let favorites = kept(&Arc::new(MemoryFileSystem::new()));
        favorites.add(favorite("a", "Done.")).unwrap();
        favorites.add(favorite("b", "Done.")).unwrap();

        assert_eq!(
            favorites.remove("a", "Done."),
            Ok(vec![favorite("b", "Done.")])
        );
        assert_eq!(
            favorites.remove("a", "unknown"),
            Ok(vec![favorite("b", "Done.")])
        );
    }
}
