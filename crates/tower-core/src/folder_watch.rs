//! Watches folders and says when what lies in them changed (spec 0043), so that a tree of
//! files stays up to date without asking again and again. Behind a trait, so tests watch
//! nothing.

use std::path::{Component, Path, PathBuf};
use std::sync::{Mutex, PoisonError};

#[cfg(target_os = "linux")]
#[path = "folder_watch_linux.rs"]
mod folder_watch_linux;

#[cfg(target_os = "linux")]
pub use folder_watch_linux::SystemFolderWatch;

/// Watches some folders at a time. Who makes one says whom it tells about a change.
pub trait FolderWatch: Send + Sync {
    /// Watches these folders from now on, each without the folders in it, and no others. A
    /// folder that cannot be watched is left out.
    fn watch(&self, folders: &[PathBuf]);
}

/// Watches nothing: where the system has no way, in tests and for example data.
#[derive(Debug, Clone, Copy, Default)]
pub struct NoFolderWatch;

impl FolderWatch for NoFolderWatch {
    fn watch(&self, _folders: &[PathBuf]) {}
}

/// Watches nothing and remembers what it was told to watch, for tests.
#[derive(Debug, Default)]
pub struct RecordingFolderWatch {
    watched: Mutex<Vec<PathBuf>>,
}

impl RecordingFolderWatch {
    /// The folders of the last call.
    pub fn watched(&self) -> Vec<PathBuf> {
        self.watched
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

impl FolderWatch for RecordingFolderWatch {
    fn watch(&self, folders: &[PathBuf]) {
        *self.watched.lock().unwrap_or_else(PoisonError::into_inner) = folders.to_vec();
    }
}

/// The folders to watch for a tree of the project in `folder` with these folders open (each
/// named from the project folder on): the project folder and the open ones in it. Nothing
/// above the project folder is watched, whoever asks. Without a project nothing is.
pub fn folders_of_tree(folder: Option<&Path>, open: &[String]) -> Vec<PathBuf> {
    let Some(folder) = folder else {
        return Vec::new();
    };
    let inside = |path: &&String| {
        !path.is_empty()
            && Path::new(path.as_str())
                .components()
                .all(|part| matches!(part, Component::Normal(_)))
    };
    let mut folders = vec![folder.to_path_buf()];
    for path in open.iter().filter(inside) {
        let open_folder = folder.join(path);
        if !folders.contains(&open_folder) {
            folders.push(open_folder);
        }
    }

    folders
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paths(names: &[&str]) -> Vec<String> {
        names.iter().map(ToString::to_string).collect()
    }

    #[test]
    fn the_project_folder_and_the_open_ones_are_watched_once_each() {
        let folders = folders_of_tree(
            Some(Path::new("/work/tower")),
            &paths(&["docs", "", "docs/entwuerfe", "docs"]),
        );

        assert_eq!(
            folders,
            vec![
                PathBuf::from("/work/tower"),
                PathBuf::from("/work/tower/docs"),
                PathBuf::from("/work/tower/docs/entwuerfe"),
            ]
        );
    }

    #[test]
    fn nothing_above_or_outside_the_project_folder_is_watched() {
        let folders = folders_of_tree(
            Some(Path::new("/work/tower")),
            &paths(&["../other", "/etc", "docs/../.."]),
        );

        assert_eq!(folders, vec![PathBuf::from("/work/tower")]);
    }

    #[test]
    fn without_a_project_nothing_is_watched() {
        assert_eq!(
            folders_of_tree(None, &paths(&["docs"])),
            Vec::<PathBuf>::new()
        );
    }

    #[test]
    fn the_recording_watch_remembers_the_last_call() {
        let watch = RecordingFolderWatch::default();

        watch.watch(&[PathBuf::from("/a"), PathBuf::from("/b")]);
        watch.watch(&[PathBuf::from("/c")]);

        assert_eq!(watch.watched(), vec![PathBuf::from("/c")]);
    }
}
