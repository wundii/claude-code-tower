//! The size of Tower's window, kept across restarts: the window comes back as large as the
//! user left it.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use serde::{Deserialize, Serialize};

use crate::file_system::FileSystem;

/// Smaller than this the window cannot be made (see `tauri.conf.json`).
const SMALLEST: WindowSize = WindowSize {
    width: 900,
    height: 520,
};
/// No screen is larger than this. A larger number in the file is a mistake.
const LARGEST_SIDE: u32 = 20_000;

/// The inner size of the window, in the pixels the layout counts in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct WindowSize {
    pub width: u32,
    pub height: u32,
}

impl WindowSize {
    /// A size a window can really have.
    fn is_sound(self) -> bool {
        (SMALLEST.width..=LARGEST_SIDE).contains(&self.width)
            && (SMALLEST.height..=LARGEST_SIDE).contains(&self.height)
    }
}

/// Remembers the size while Tower runs and writes it to its file when asked to.
pub struct KeptWindowSize {
    file: PathBuf,
    state: Mutex<State>,
}

struct State {
    /// The size the window has now, as far as it was told.
    now: Option<WindowSize>,
    /// The size that stands in the file.
    written: Option<WindowSize>,
}

impl KeptWindowSize {
    /// Reads the size from the file. A missing or broken file means no size is known.
    pub fn load(file_system: &dyn FileSystem, file: &Path) -> Self {
        let written = file_system
            .read_text(file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str::<WindowSize>(&text).ok())
            .filter(|size| size.is_sound());

        Self {
            file: file.to_path_buf(),
            state: Mutex::new(State {
                now: written,
                written,
            }),
        }
    }

    /// The size the window is to have, or `None` if none is known.
    pub fn size(&self) -> Option<WindowSize> {
        self.lock().now
    }

    /// The window has this size now. A size no window can have is ignored: a minimized
    /// window reports nonsense.
    pub fn remember(&self, size: WindowSize) {
        if size.is_sound() {
            self.lock().now = Some(size);
        }
    }

    /// Writes the size to the file, if it differs from what stands there. A file that
    /// cannot be written only means the window starts in its usual size.
    pub fn save(&self, file_system: &dyn FileSystem) {
        let mut state = self.lock();
        let Some(size) = state.now else {
            return;
        };
        if state.written == Some(size) {
            return;
        }

        if let Ok(text) = serde_json::to_string(&size)
            && file_system.write_text(&self.file, &text).is_ok()
        {
            state.written = Some(size);
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    const FILE: &str = "/home/me/.config/tower/window.json";
    const SIZE: WindowSize = WindowSize {
        width: 1400,
        height: 900,
    };

    #[test]
    fn nothing_is_known_without_a_file() {
        let kept = KeptWindowSize::load(&MemoryFileSystem::new(), Path::new(FILE));

        assert_eq!(kept.size(), None);
    }

    #[test]
    fn the_size_is_back_after_a_restart() {
        let files = MemoryFileSystem::new();
        let before = KeptWindowSize::load(&files, Path::new(FILE));
        before.remember(SIZE);
        before.save(&files);

        let after = KeptWindowSize::load(&files, Path::new(FILE));

        assert_eq!(after.size(), Some(SIZE));
    }

    #[test]
    fn a_size_that_was_not_saved_is_gone_after_a_restart() {
        let files = MemoryFileSystem::new();
        KeptWindowSize::load(&files, Path::new(FILE)).remember(SIZE);

        let after = KeptWindowSize::load(&files, Path::new(FILE));

        assert_eq!(after.size(), None);
    }

    #[test]
    fn a_size_no_window_can_have_is_ignored() {
        let kept = KeptWindowSize::load(&MemoryFileSystem::new(), Path::new(FILE));
        kept.remember(SIZE);

        kept.remember(WindowSize {
            width: 0,
            height: 0,
        });

        assert_eq!(kept.size(), Some(SIZE));
    }

    #[test]
    fn a_broken_or_absurd_file_means_no_size() {
        let files = MemoryFileSystem::new();
        files.add_file(FILE, "not json");
        assert_eq!(KeptWindowSize::load(&files, Path::new(FILE)).size(), None);

        files.add_file(FILE, r#"{"width":5,"height":900000}"#);
        assert_eq!(KeptWindowSize::load(&files, Path::new(FILE)).size(), None);
    }

    #[test]
    fn saving_again_without_a_change_writes_nothing() {
        let files = MemoryFileSystem::new();
        let kept = KeptWindowSize::load(&files, Path::new(FILE));
        kept.remember(SIZE);
        kept.save(&files);
        files.add_file(FILE, "changed by someone else");

        kept.save(&files);

        assert_eq!(
            files.read_text(Path::new(FILE)).unwrap().as_deref(),
            Some("changed by someone else")
        );
    }
}
