//! Watches folders with inotify: the system tells when something in a folder changes, so
//! nothing is asked again and again (spec 0043, BA5).

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use inotify::{EventMask, Inotify, WatchDescriptor, WatchMask, Watches};

use super::FolderWatch;

/// How long changes are collected before they are told as one.
const PAUSE: Duration = Duration::from_secs(1);
/// Room for the events of one read.
const BUFFER_SIZE: usize = 4096;

/// Called when something in a watched folder changed.
pub type OnChange = Arc<dyn Fn() + Send + Sync>;

/// The folders watched right now, and the way to change them.
struct Watching {
    watches: Watches,
    watched: HashMap<PathBuf, WatchDescriptor>,
}

/// Watches folders of this machine. A thread waits for what the system tells; it is started
/// with the first folder and stays, asleep while nothing is watched.
pub struct SystemFolderWatch {
    on_change: OnChange,
    pause: Duration,
    watching: Mutex<Option<Watching>>,
}

impl SystemFolderWatch {
    /// A watch that tells `on_change` about changes, at most once a second.
    pub fn new(on_change: OnChange) -> Self {
        Self::with_pause(on_change, PAUSE)
    }

    /// A watch that collects changes for `pause` before it tells them as one.
    pub fn with_pause(on_change: OnChange, pause: Duration) -> Self {
        Self {
            on_change,
            pause,
            watching: Mutex::new(None),
        }
    }

    /// Starts the thread that waits for the system. `None` if the system does not let it.
    fn start(&self) -> Option<Watching> {
        let inotify = Inotify::init().ok()?;
        let watches = inotify.watches();
        let on_change = self.on_change.clone();
        let pause = self.pause;
        thread::Builder::new()
            .name("folder-watch".to_string())
            .spawn(move || listen(inotify, pause, &on_change))
            .ok()?;

        Some(Watching {
            watches,
            watched: HashMap::new(),
        })
    }
}

impl FolderWatch for SystemFolderWatch {
    fn watch(&self, folders: &[PathBuf]) {
        let mut watching = self.watching.lock().unwrap_or_else(PoisonError::into_inner);
        if watching.is_none() {
            if folders.is_empty() {
                return;
            }
            *watching = self.start();
        }
        let Some(Watching { watches, watched }) = watching.as_mut() else {
            return;
        };

        let gone: Vec<PathBuf> = watched
            .keys()
            .filter(|folder| !folders.contains(folder))
            .cloned()
            .collect();
        for folder in gone {
            if let Some(descriptor) = watched.remove(&folder) {
                // A folder that was deleted is not watched any more anyway.
                watches.remove(descriptor).ok();
            }
        }
        for folder in folders {
            if watched.contains_key(folder) {
                continue;
            }
            // What comes, goes or changes its name in the folder, and a file that was written.
            let mask = WatchMask::CREATE
                | WatchMask::DELETE
                | WatchMask::MOVED_FROM
                | WatchMask::MOVED_TO
                | WatchMask::CLOSE_WRITE
                | WatchMask::ONLYDIR;
            if let Ok(descriptor) = watches.add(folder, mask) {
                watched.insert(folder.clone(), descriptor);
            }
        }
    }
}

/// Waits for what the system tells and passes it on: after the first change it collects
/// what follows for `pause`, then tells all of it as one. Ends when the system ends it.
fn listen(mut inotify: Inotify, pause: Duration, on_change: &OnChange) {
    let mut buffer = [0; BUFFER_SIZE];

    loop {
        let Ok(events) = inotify.read_events_blocking(&mut buffer) else {
            return;
        };
        // The end of a watch is told too; that is no change in a folder.
        let changed = events
            .filter(|event| !event.mask.contains(EventMask::IGNORED))
            .count()
            > 0;
        if !changed {
            continue;
        }

        thread::sleep(pause);
        while inotify
            .read_events(&mut buffer)
            .is_ok_and(|mut events| events.next().is_some())
        {}
        on_change();
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::sync::mpsc::{Receiver, channel};

    use super::*;

    const SHORT: Duration = Duration::from_millis(50);
    const LONG: Duration = Duration::from_secs(5);

    /// An empty folder of this test, and a watch that sends a sign for each change it tells.
    fn watched(name: &str) -> (PathBuf, SystemFolderWatch, Receiver<()>) {
        let folder =
            std::env::temp_dir().join(format!("tower-watch-{name}-{}", std::process::id()));
        fs::remove_dir_all(&folder).ok();
        fs::create_dir_all(folder.join("inner")).unwrap();
        let (sender, receiver) = channel();
        let sender = Mutex::new(sender);
        let on_change: OnChange = Arc::new(move || {
            sender
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .send(())
                .ok();
        });

        (
            folder,
            SystemFolderWatch::with_pause(on_change, SHORT),
            receiver,
        )
    }

    #[test]
    fn a_new_file_in_a_watched_folder_is_told_once() {
        let (folder, watch, told) = watched("new");
        watch.watch(std::slice::from_ref(&folder));

        fs::write(folder.join("a.html"), "a").unwrap();
        fs::write(folder.join("b.html"), "b").unwrap();

        assert!(told.recv_timeout(LONG).is_ok());
        assert!(told.recv_timeout(SHORT * 6).is_err());
        fs::remove_dir_all(&folder).ok();
    }

    #[test]
    fn a_folder_in_a_watched_one_is_not_watched_with_it() {
        let (folder, watch, told) = watched("inner");
        watch.watch(std::slice::from_ref(&folder));

        fs::write(folder.join("inner/a.html"), "a").unwrap();

        assert!(told.recv_timeout(SHORT * 6).is_err());
        fs::remove_dir_all(&folder).ok();
    }

    #[test]
    fn a_folder_that_is_not_watched_any_more_tells_nothing() {
        let (folder, watch, told) = watched("gone");
        watch.watch(std::slice::from_ref(&folder));
        watch.watch(&[]);

        fs::write(folder.join("a.html"), "a").unwrap();

        assert!(told.recv_timeout(SHORT * 6).is_err());
        fs::remove_dir_all(&folder).ok();
    }

    #[test]
    fn a_folder_that_is_not_there_is_left_out() {
        let (folder, watch, told) = watched("missing");
        watch.watch(&[folder.join("nowhere"), folder.clone()]);

        fs::write(folder.join("a.html"), "a").unwrap();

        assert!(told.recv_timeout(LONG).is_ok());
        fs::remove_dir_all(&folder).ok();
    }
}
