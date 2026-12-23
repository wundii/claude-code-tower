//! Access to files behind a trait, so code that reads and writes them can be tested without a
//! disk.

use std::collections::{BTreeMap, BTreeSet};
use std::io;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::SystemTime;

/// A file in a folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileInfo {
    /// The file's name, without the folder.
    pub name: String,
    /// When the file was last written.
    pub modified: SystemTime,
    /// How large it is, in bytes.
    pub bytes: u64,
}

/// What lies in a folder: a file or a folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FolderEntry {
    /// Its name, without the folder.
    pub name: String,
    pub kind: EntryKind,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EntryKind {
    /// A file, or a link to one.
    File,
    Folder,
    /// A link to a folder. Who follows it may go round in circles.
    LinkedFolder,
}

/// What became of replacing a text.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Replaced {
    Written,
    /// The file holds something else than expected, so nothing was written.
    OtherText,
}

/// The file operations Tower needs.
pub trait FileSystem: Send + Sync {
    /// The file's text, or `None` if there is no such file.
    ///
    /// # Errors
    ///
    /// Fails if the file exists but cannot be read as text.
    fn read_text(&self, path: &Path) -> io::Result<Option<String>>;

    /// Writes the file and creates the folders above it. A reader sees either the old or the
    /// new text, never half of it.
    ///
    /// # Errors
    ///
    /// Fails if the file or a folder cannot be written.
    fn write_text(&self, path: &Path, text: &str) -> io::Result<()>;

    /// Puts `new` in the place of `expected`, or makes the file where `expected` is `None`.
    /// Does nothing if the file holds something else by now. A reader sees either the old or
    /// the new text. The file keeps its permissions.
    ///
    /// # Errors
    ///
    /// Fails if the file cannot be read or may not be written.
    fn replace_text(&self, path: &Path, expected: Option<&str>, new: &str) -> io::Result<Replaced>;

    /// Takes the file away. One that is not there is fine.
    ///
    /// # Errors
    ///
    /// Fails if the file is there and cannot be taken away.
    fn remove(&self, path: &Path) -> io::Result<()>;

    /// Gives the file another path, but never one that is taken.
    ///
    /// # Errors
    ///
    /// Fails if there is no such file, if something lies at `to`, or if it may not be moved.
    fn move_file(&self, from: &Path, to: &Path) -> io::Result<()>;

    /// The path without links in it.
    ///
    /// # Errors
    ///
    /// Fails if there is nothing at the path.
    fn resolve(&self, path: &Path) -> io::Result<PathBuf>;

    /// Whether the path is an existing folder.
    fn is_folder(&self, path: &Path) -> bool;

    /// The files directly in the folder, in no particular order. A folder that does not
    /// exist has none.
    ///
    /// # Errors
    ///
    /// Fails if the folder exists but cannot be read.
    fn list_files(&self, folder: &Path) -> io::Result<Vec<FileInfo>>;

    /// The files and folders directly in the folder, in no particular order. What is neither,
    /// like a socket or a link to nothing, is left out.
    ///
    /// # Errors
    ///
    /// Fails if the folder does not exist or cannot be read.
    fn list_folder(&self, folder: &Path) -> io::Result<Vec<FolderEntry>>;

    /// The first `max_bytes` of the file as they are.
    ///
    /// # Errors
    ///
    /// Fails if the file cannot be read.
    fn read_start_bytes(&self, path: &Path, max_bytes: u64) -> io::Result<Vec<u8>>;

    /// The first `max_bytes` of the file as text. Bytes that are no text become `�`. For
    /// files that are too big to read whole.
    ///
    /// # Errors
    ///
    /// Fails if the file cannot be read.
    fn read_start(&self, path: &Path, max_bytes: u64) -> io::Result<String> {
        let bytes = self.read_start_bytes(path, max_bytes)?;

        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }

    /// The last `max_bytes` of the file as text, like [`FileSystem::read_start`].
    ///
    /// # Errors
    ///
    /// Fails if the file cannot be read.
    fn read_end(&self, path: &Path, max_bytes: u64) -> io::Result<String>;

    /// The file's bytes as they are, or `None` if there is no such file or it is longer
    /// than `max_bytes`. For files that are no text, like pictures.
    ///
    /// # Errors
    ///
    /// Fails if the file exists but cannot be read.
    fn read_bytes(&self, path: &Path, max_bytes: u64) -> io::Result<Option<Vec<u8>>>;
}

/// The disk of the machine Tower runs on.
#[derive(Debug, Clone, Copy, Default)]
pub struct LocalFileSystem;

impl FileSystem for LocalFileSystem {
    fn read_text(&self, path: &Path) -> io::Result<Option<String>> {
        match std::fs::read_to_string(path) {
            Ok(text) => Ok(Some(text)),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error),
        }
    }

    fn write_text(&self, path: &Path, text: &str) -> io::Result<()> {
        if let Some(folder) = path.parent() {
            std::fs::create_dir_all(folder)?;
        }

        // Write next to the file, then rename: the rename replaces the file in one step.
        let mut draft = path.as_os_str().to_owned();
        draft.push(".new");
        let draft = PathBuf::from(draft);

        std::fs::write(&draft, text)?;
        std::fs::rename(&draft, path)
    }

    fn replace_text(&self, path: &Path, expected: Option<&str>, new: &str) -> io::Result<Replaced> {
        let Some(expected) = expected else {
            return create(path, new);
        };
        // Replacing would get around a file that may not be written: it only needs the folder.
        let file = match std::fs::OpenOptions::new().write(true).open(path) {
            Ok(file) => file,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                return Ok(Replaced::OtherText);
            }
            Err(error) => return Err(error),
        };
        let permissions = file.metadata()?.permissions();
        drop(file);

        let draft = draft_beside(path);
        let replaced = write_whole(&draft, new, Some(permissions)).and_then(|()| {
            // Last of all before the file is replaced, so as little as possible can happen
            // in between.
            if std::fs::read(path)? != expected.as_bytes() {
                return Ok(Replaced::OtherText);
            }
            std::fs::rename(&draft, path)?;
            Ok(Replaced::Written)
        });
        if !matches!(replaced, Ok(Replaced::Written)) {
            // It is of no use any more; one that was never made cannot be removed.
            let _ = std::fs::remove_file(&draft);
        }

        match replaced {
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Replaced::OtherText),
            other => other,
        }
    }

    fn remove(&self, path: &Path) -> io::Result<()> {
        match std::fs::remove_file(path) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        }
    }

    fn move_file(&self, from: &Path, to: &Path) -> io::Result<()> {
        // A second name fails where a file lies already; a rename would replace it.
        match std::fs::hard_link(from, to) {
            Ok(()) => std::fs::remove_file(from),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => Err(error),
            // Not every disk knows second names.
            Err(_) if to.exists() => Err(io::ErrorKind::AlreadyExists.into()),
            Err(_) => std::fs::rename(from, to),
        }
    }

    fn resolve(&self, path: &Path) -> io::Result<PathBuf> {
        std::fs::canonicalize(path)
    }

    fn is_folder(&self, path: &Path) -> bool {
        path.is_dir()
    }

    fn list_files(&self, folder: &Path) -> io::Result<Vec<FileInfo>> {
        let entries = match std::fs::read_dir(folder) {
            Ok(entries) => entries,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(error) => return Err(error),
        };

        let mut files = Vec::new();
        for entry in entries {
            let entry = entry?;
            let metadata = entry.metadata()?;
            if metadata.is_file() {
                files.push(FileInfo {
                    name: entry.file_name().to_string_lossy().into_owned(),
                    modified: metadata.modified()?,
                    bytes: metadata.len(),
                });
            }
        }

        Ok(files)
    }

    fn list_folder(&self, folder: &Path) -> io::Result<Vec<FolderEntry>> {
        let mut entries = Vec::new();
        for entry in std::fs::read_dir(folder)? {
            let entry = entry?;
            let file_type = entry.file_type()?;
            let kind = if file_type.is_dir() {
                EntryKind::Folder
            } else if file_type.is_file() {
                EntryKind::File
            } else {
                match std::fs::metadata(entry.path()) {
                    Ok(target) if target.is_dir() => EntryKind::LinkedFolder,
                    Ok(target) if target.is_file() => EntryKind::File,
                    _ => continue,
                }
            };
            entries.push(FolderEntry {
                name: entry.file_name().to_string_lossy().into_owned(),
                kind,
            });
        }

        Ok(entries)
    }

    fn read_start_bytes(&self, path: &Path, max_bytes: u64) -> io::Result<Vec<u8>> {
        let mut bytes = Vec::new();
        std::fs::File::open(path)?
            .take(max_bytes)
            .read_to_end(&mut bytes)?;

        Ok(bytes)
    }

    fn read_end(&self, path: &Path, max_bytes: u64) -> io::Result<String> {
        let mut file = std::fs::File::open(path)?;
        let size = file.metadata()?.len();
        file.seek(SeekFrom::Start(size.saturating_sub(max_bytes)))?;

        let mut bytes = Vec::new();
        file.read_to_end(&mut bytes)?;

        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }

    fn read_bytes(&self, path: &Path, max_bytes: u64) -> io::Result<Option<Vec<u8>>> {
        match std::fs::metadata(path) {
            Ok(file) if file.len() > max_bytes => Ok(None),
            Ok(_) => std::fs::read(path).map(Some),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error),
        }
    }
}

/// Makes a file that is not there yet.
fn create(path: &Path, text: &str) -> io::Result<Replaced> {
    match write_whole(path, text, None) {
        Ok(()) => Ok(Replaced::Written),
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => Ok(Replaced::OtherText),
        Err(error) => Err(error),
    }
}

/// Writes a new file and waits until it is on the disk. Fails if there is one already.
fn write_whole(
    path: &Path,
    text: &str,
    permissions: Option<std::fs::Permissions>,
) -> io::Result<()> {
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)?;
    if let Some(permissions) = permissions {
        file.set_permissions(permissions)?;
    }
    file.write_all(text.as_bytes())?;
    file.sync_all()
}

/// A name beside the file that nothing else uses.
fn draft_beside(path: &Path) -> PathBuf {
    static COUNT: AtomicU32 = AtomicU32::new(0);

    let name = path
        .file_name()
        .map_or_default(|name| name.to_string_lossy().into_owned());
    let count = COUNT.fetch_add(1, Ordering::Relaxed);
    path.with_file_name(format!(".{name}.tower-{}-{count}", std::process::id()))
}

/// Files and folders that exist only in memory: for tests and for the UI's example data.
#[derive(Debug, Default)]
pub struct MemoryFileSystem {
    files: Mutex<BTreeMap<PathBuf, String>>,
    modified: Mutex<BTreeMap<PathBuf, SystemTime>>,
    folders: Mutex<BTreeSet<PathBuf>>,
    linked_folders: Mutex<BTreeSet<PathBuf>>,
    read_only: Mutex<bool>,
}

impl MemoryFileSystem {
    pub fn new() -> Self {
        Self::default()
    }

    /// Makes the folder exist.
    pub fn add_folder(&self, path: impl Into<PathBuf>) {
        lock(&self.folders).insert(path.into());
    }

    /// Makes a link to some folder exist.
    pub fn add_linked_folder(&self, path: impl Into<PathBuf>) {
        lock(&self.linked_folders).insert(path.into());
    }

    /// Makes the folder disappear.
    pub fn remove_folder(&self, path: &Path) {
        lock(&self.folders).remove(path);
    }

    /// Makes the file exist with this text.
    pub fn add_file(&self, path: impl Into<PathBuf>, text: &str) {
        lock(&self.files).insert(path.into(), text.to_string());
    }

    /// Makes the file exist with this text and this time of its last change.
    pub fn add_file_modified(&self, path: impl Into<PathBuf>, text: &str, modified: SystemTime) {
        let path = path.into();
        lock(&self.modified).insert(path.clone(), modified);
        lock(&self.files).insert(path, text.to_string());
    }

    fn text(&self, path: &Path) -> io::Result<String> {
        lock(&self.files)
            .get(path)
            .cloned()
            .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "no such file"))
    }

    /// From now on every write fails, as on a full or write-protected disk.
    pub fn refuse_writes(&self) {
        *lock(&self.read_only) = true;
    }

    /// Writes work again.
    pub fn allow_writes(&self) {
        *lock(&self.read_only) = false;
    }
}

impl FileSystem for MemoryFileSystem {
    fn read_text(&self, path: &Path) -> io::Result<Option<String>> {
        Ok(lock(&self.files).get(path).cloned())
    }

    fn write_text(&self, path: &Path, text: &str) -> io::Result<()> {
        if *lock(&self.read_only) {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "writes are refused",
            ));
        }

        lock(&self.files).insert(path.to_path_buf(), text.to_string());
        Ok(())
    }

    fn replace_text(&self, path: &Path, expected: Option<&str>, new: &str) -> io::Result<Replaced> {
        if *lock(&self.read_only) {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "writes are refused",
            ));
        }
        let mut files = lock(&self.files);
        if files.get(path).map(String::as_str) != expected {
            return Ok(Replaced::OtherText);
        }

        files.insert(path.to_path_buf(), new.to_string());
        Ok(Replaced::Written)
    }

    fn remove(&self, path: &Path) -> io::Result<()> {
        lock(&self.files).remove(path);
        Ok(())
    }

    fn move_file(&self, from: &Path, to: &Path) -> io::Result<()> {
        let mut files = lock(&self.files);
        let mut folders = lock(&self.folders);
        if files.contains_key(to) || folders.contains(to) {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
        if folders.remove(from) {
            folders.insert(to.to_path_buf());
            let inside: Vec<PathBuf> = files
                .keys()
                .filter(|path| path.starts_with(from))
                .cloned()
                .collect();
            for path in inside {
                if let (Some(text), Ok(rest)) = (files.remove(&path), path.strip_prefix(from)) {
                    files.insert(to.join(rest), text);
                }
            }
            return Ok(());
        }
        let text = files.remove(from).ok_or(io::ErrorKind::NotFound)?;
        files.insert(to.to_path_buf(), text);
        Ok(())
    }

    fn resolve(&self, path: &Path) -> io::Result<PathBuf> {
        Ok(path.to_path_buf())
    }

    fn is_folder(&self, path: &Path) -> bool {
        lock(&self.folders).contains(path)
    }

    fn list_files(&self, folder: &Path) -> io::Result<Vec<FileInfo>> {
        let modified = lock(&self.modified);
        let files = lock(&self.files)
            .iter()
            .filter(|(path, _)| path.parent() == Some(folder))
            .filter_map(|(path, text)| {
                Some(FileInfo {
                    name: path.file_name()?.to_string_lossy().into_owned(),
                    modified: modified
                        .get(path)
                        .copied()
                        .unwrap_or(SystemTime::UNIX_EPOCH),
                    bytes: u64::try_from(text.len()).unwrap_or(u64::MAX),
                })
            })
            .collect();

        Ok(files)
    }

    fn list_folder(&self, folder: &Path) -> io::Result<Vec<FolderEntry>> {
        let mut entries = BTreeMap::new();
        // The first part of the path below the folder: a folder, unless it is the whole rest.
        let mut note = |path: &Path, last: EntryKind| {
            let mut rest = path.strip_prefix(folder).into_iter().flat_map(Path::iter);
            if let Some(name) = rest.next() {
                let kind = if rest.next().is_some() {
                    EntryKind::Folder
                } else {
                    last
                };
                entries.insert(name.to_string_lossy().into_owned(), kind);
            }
        };
        for path in lock(&self.folders).iter() {
            note(path, EntryKind::Folder);
        }
        for path in lock(&self.files).keys() {
            note(path, EntryKind::File);
        }
        for path in lock(&self.linked_folders).iter() {
            note(path, EntryKind::LinkedFolder);
        }
        if entries.is_empty() && !self.is_folder(folder) {
            return Err(io::ErrorKind::NotFound.into());
        }

        Ok(entries
            .into_iter()
            .map(|(name, kind)| FolderEntry { name, kind })
            .collect())
    }

    fn read_start_bytes(&self, path: &Path, max_bytes: u64) -> io::Result<Vec<u8>> {
        let mut bytes = self.text(path)?.into_bytes();
        bytes.truncate(usize::try_from(max_bytes).unwrap_or(usize::MAX));

        Ok(bytes)
    }

    fn read_end(&self, path: &Path, max_bytes: u64) -> io::Result<String> {
        let text = self.text(path)?;
        let length = text
            .len()
            .min(usize::try_from(max_bytes).unwrap_or(usize::MAX));

        Ok(String::from_utf8_lossy(&text.as_bytes()[text.len() - length..]).into_owned())
    }

    fn read_bytes(&self, path: &Path, max_bytes: u64) -> io::Result<Option<Vec<u8>>> {
        let fits = |text: &String| u64::try_from(text.len()).is_ok_and(|size| size <= max_bytes);

        Ok(lock(&self.files)
            .get(path)
            .filter(|text| fits(text))
            .map(|text| text.as_bytes().to_vec()))
    }
}

/// Locks, also after another thread panicked while holding the lock: the data is plain and
/// stays usable.
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder of its own under the system's temp folder, removed again when dropped.
    struct Scratch(PathBuf);

    impl Scratch {
        fn new(name: &str) -> Self {
            let folder = std::env::temp_dir().join(format!("tower-{name}-{}", std::process::id()));
            std::fs::create_dir_all(&folder).unwrap();
            Self(folder)
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn local_reads_back_what_it_wrote() {
        let scratch = Scratch::new("read-back");
        let file = scratch.0.join("deep/down/file.txt");

        LocalFileSystem.write_text(&file, "first").unwrap();
        LocalFileSystem.write_text(&file, "second").unwrap();

        assert_eq!(
            LocalFileSystem.read_text(&file).unwrap().as_deref(),
            Some("second")
        );
    }

    #[test]
    fn local_replaces_only_the_text_that_is_expected() {
        let scratch = Scratch::new("replace");
        let file = scratch.0.join("file.txt");
        std::fs::write(&file, "old").unwrap();

        let other = LocalFileSystem.replace_text(&file, Some("else"), "new");
        let gone = LocalFileSystem.replace_text(&scratch.0.join("no.txt"), Some("old"), "new");
        let there = LocalFileSystem.replace_text(&file, None, "new");
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "old");
        let written = LocalFileSystem.replace_text(&file, Some("old"), "new");

        assert_eq!(other.unwrap(), Replaced::OtherText);
        assert_eq!(gone.unwrap(), Replaced::OtherText);
        assert_eq!(there.unwrap(), Replaced::OtherText);
        assert_eq!(written.unwrap(), Replaced::Written);
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "new");
        // Nothing but the file is left.
        assert_eq!(std::fs::read_dir(&scratch.0).unwrap().count(), 1);
    }

    #[test]
    fn local_does_not_get_around_a_file_that_may_not_be_written() {
        let scratch = Scratch::new("replace-locked");
        let file = scratch.0.join("file.txt");
        std::fs::write(&file, "old").unwrap();
        let mut permissions = std::fs::metadata(&file).unwrap().permissions();
        permissions.set_readonly(true);
        std::fs::set_permissions(&file, permissions.clone()).unwrap();

        let result = LocalFileSystem.replace_text(&file, Some("old"), "new");

        assert_eq!(
            result.map_err(|error| error.kind()),
            Err(io::ErrorKind::PermissionDenied)
        );
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "old");
    }

    #[cfg(unix)]
    #[test]
    fn local_keeps_the_permissions_of_a_file_it_replaces() {
        use std::os::unix::fs::PermissionsExt;
        let scratch = Scratch::new("replace-mode");
        let file = scratch.0.join("run.sh");
        std::fs::write(&file, "old").unwrap();
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o751)).unwrap();

        LocalFileSystem
            .replace_text(&file, Some("old"), "new")
            .unwrap();

        let mode = std::fs::metadata(&file).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o751);
    }

    #[test]
    fn local_leaves_no_draft_behind() {
        let scratch = Scratch::new("no-draft");
        let file = scratch.0.join("file.txt");

        LocalFileSystem.write_text(&file, "text").unwrap();

        assert_eq!(std::fs::read_dir(&scratch.0).unwrap().count(), 1);
    }

    #[test]
    fn local_returns_none_for_a_missing_file() {
        let scratch = Scratch::new("missing");

        assert_eq!(
            LocalFileSystem
                .read_text(&scratch.0.join("nothing"))
                .unwrap(),
            None
        );
    }

    #[test]
    fn local_moves_a_file_but_never_over_another() {
        let scratch = Scratch::new("move");
        let (from, to) = (scratch.0.join("Old.php"), scratch.0.join("New.php"));
        std::fs::write(&from, "mine").unwrap();
        std::fs::write(&to, "theirs").unwrap();

        let refused = LocalFileSystem.move_file(&from, &to);
        std::fs::remove_file(&to).unwrap();
        LocalFileSystem.move_file(&from, &to).unwrap();

        assert_eq!(
            refused.map_err(|error| error.kind()),
            Err(io::ErrorKind::AlreadyExists)
        );
        assert_eq!(std::fs::read_to_string(&to).unwrap(), "mine");
        assert!(!from.exists());
    }

    #[test]
    fn local_tells_a_folder_from_a_file() {
        let scratch = Scratch::new("folder");
        let file = scratch.0.join("file.txt");
        LocalFileSystem.write_text(&file, "text").unwrap();

        assert!(LocalFileSystem.is_folder(&scratch.0));
        assert!(!LocalFileSystem.is_folder(&file));
        assert!(!LocalFileSystem.is_folder(&scratch.0.join("nothing")));
    }

    #[test]
    fn local_lists_the_files_of_a_folder_but_not_its_folders() {
        let scratch = Scratch::new("list");
        LocalFileSystem
            .write_text(&scratch.0.join("a.txt"), "a")
            .unwrap();
        LocalFileSystem
            .write_text(&scratch.0.join("inner/b.txt"), "b")
            .unwrap();

        let files = LocalFileSystem.list_files(&scratch.0).unwrap();

        let names: Vec<&str> = files.iter().map(|file| file.name.as_str()).collect();
        assert_eq!(names, ["a.txt"]);
    }

    #[test]
    fn local_tells_files_folders_and_links_apart() {
        let folder = Scratch::new("list-folder");
        let files = LocalFileSystem;
        files.write_text(&folder.0.join("a.txt"), "a").unwrap();
        files
            .write_text(&folder.0.join("inner/b.txt"), "b")
            .unwrap();
        std::os::unix::fs::symlink(folder.0.join("inner"), folder.0.join("to-folder")).unwrap();
        std::os::unix::fs::symlink(folder.0.join("a.txt"), folder.0.join("to-file")).unwrap();
        std::os::unix::fs::symlink(folder.0.join("nothing"), folder.0.join("broken")).unwrap();

        let mut entries = files.list_folder(&folder.0.join("")).unwrap();

        entries.sort_by(|a, b| a.name.cmp(&b.name));
        let found: Vec<(&str, EntryKind)> = entries
            .iter()
            .map(|entry| (entry.name.as_str(), entry.kind))
            .collect();
        assert_eq!(
            found,
            vec![
                ("a.txt", EntryKind::File),
                ("inner", EntryKind::Folder),
                ("to-file", EntryKind::File),
                ("to-folder", EntryKind::LinkedFolder),
            ]
        );
    }

    #[test]
    fn local_lists_nothing_for_a_missing_folder() {
        let scratch = Scratch::new("list-missing");

        assert_eq!(
            LocalFileSystem
                .list_files(&scratch.0.join("nothing"))
                .unwrap(),
            []
        );
    }

    #[test]
    fn local_reads_only_the_start_or_the_end_of_a_file() {
        let scratch = Scratch::new("partial");
        let file = scratch.0.join("file.txt");
        LocalFileSystem.write_text(&file, "0123456789").unwrap();

        assert_eq!(LocalFileSystem.read_start(&file, 3).unwrap(), "012");
        assert_eq!(LocalFileSystem.read_end(&file, 3).unwrap(), "789");
        assert_eq!(
            LocalFileSystem.read_start(&file, 100).unwrap(),
            "0123456789"
        );
        assert_eq!(LocalFileSystem.read_end(&file, 100).unwrap(), "0123456789");
    }

    #[test]
    fn local_reads_the_bytes_of_a_file_that_is_not_too_long() {
        let scratch = Scratch::new("bytes");
        let file = scratch.0.join("picture.png");
        std::fs::write(&file, [0x89, 0x50, 0xff]).unwrap();

        assert_eq!(
            LocalFileSystem.read_bytes(&file, 3).unwrap(),
            Some(vec![0x89, 0x50, 0xff])
        );
        assert_eq!(LocalFileSystem.read_bytes(&file, 2).unwrap(), None);
        assert_eq!(
            LocalFileSystem
                .read_bytes(&scratch.0.join("nothing.png"), 3)
                .unwrap(),
            None
        );
    }

    #[test]
    fn memory_reads_the_bytes_of_a_file_that_is_not_too_long() {
        let files = MemoryFileSystem::new();
        files.add_file("/a/file", "012");

        assert_eq!(
            files.read_bytes(Path::new("/a/file"), 3).unwrap(),
            Some(b"012".to_vec())
        );
        assert_eq!(files.read_bytes(Path::new("/a/file"), 2).unwrap(), None);
        assert_eq!(files.read_bytes(Path::new("/a/nothing"), 3).unwrap(), None);
    }

    #[test]
    fn memory_lists_the_files_of_a_folder_with_their_time() {
        let files = MemoryFileSystem::new();
        let time = SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(60);
        files.add_file_modified("/a/one", "1", time);
        files.add_file("/a/inner/two", "2");

        let listed = files.list_files(Path::new("/a")).unwrap();

        assert_eq!(
            listed,
            [FileInfo {
                name: "one".to_string(),
                modified: time,
                bytes: 1
            }]
        );
    }

    #[test]
    fn memory_reads_only_the_start_or_the_end_of_a_file() {
        let files = MemoryFileSystem::new();
        files.add_file("/a/file", "0123456789");

        assert_eq!(files.read_start(Path::new("/a/file"), 3).unwrap(), "012");
        assert_eq!(files.read_end(Path::new("/a/file"), 3).unwrap(), "789");
        assert_eq!(
            files.read_end(Path::new("/a/file"), 100).unwrap(),
            "0123456789"
        );
        assert!(files.read_start(Path::new("/a/nothing"), 3).is_err());
    }

    #[test]
    fn memory_reads_back_what_it_wrote() {
        let files = MemoryFileSystem::new();

        files.write_text(Path::new("/a/file"), "text").unwrap();

        assert_eq!(
            files.read_text(Path::new("/a/file")).unwrap().as_deref(),
            Some("text")
        );
        assert_eq!(files.read_text(Path::new("/a/other")).unwrap(), None);
    }

    #[test]
    fn memory_knows_only_the_folders_it_was_given() {
        let files = MemoryFileSystem::new();
        files.add_folder("/a");

        assert!(files.is_folder(Path::new("/a")));
        assert!(!files.is_folder(Path::new("/b")));

        files.remove_folder(Path::new("/a"));
        assert!(!files.is_folder(Path::new("/a")));
    }

    #[test]
    fn memory_can_refuse_writes() {
        let files = MemoryFileSystem::new();
        files.refuse_writes();

        assert!(files.write_text(Path::new("/a/file"), "text").is_err());
    }
}
