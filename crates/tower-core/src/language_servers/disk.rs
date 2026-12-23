//! The files of a project a language server reads, with when each was changed last. A
//! language server does not see what others write, like a session of Claude Code: Tower
//! compares and tells it (spec 0045, U4).

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

/// Folders whose files hardly change while Tower runs, and are too many to look at each time.
const LEFT_OUT: [&str; 2] = ["vendor", "node_modules"];

/// Marks a folder that a program can make again at any time, like `target` of cargo
/// (<https://bford.info/cachedir>).
const CACHE_MARK: &str = "CACHEDIR.TAG";

/// What became of a file, with the numbers of the protocol.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Change {
    Created = 1,
    Changed = 2,
    Deleted = 3,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ProjectFiles(BTreeMap<PathBuf, SystemTime>);

impl ProjectFiles {
    /// The files below `root` with one of these endings, without hidden folders, those of
    /// foreign packages and what a build made.
    pub fn read(root: &Path, endings: &[&str]) -> Self {
        let mut files = BTreeMap::new();
        let mut folders = vec![root.to_path_buf()];
        while let Some(folder) = folders.pop() {
            if folder.join(CACHE_MARK).exists() {
                continue;
            }
            let Ok(entries) = fs::read_dir(folder) else {
                continue;
            };
            for entry in entries.flatten() {
                let name = entry.file_name();
                let name = name.to_string_lossy();
                let Ok(kind) = entry.file_type() else {
                    continue;
                };
                if kind.is_dir() {
                    if !name.starts_with('.') && !LEFT_OUT.contains(&name.as_ref()) {
                        folders.push(entry.path());
                    }
                    continue;
                }
                let path = entry.path();
                let wanted = path
                    .extension()
                    .and_then(|ending| ending.to_str())
                    .is_some_and(|ending| endings.contains(&ending));
                if wanted && let Ok(modified) = entry.metadata().and_then(|file| file.modified()) {
                    files.insert(path, modified);
                }
            }
        }
        Self(files)
    }

    /// What has to happen to these files to become `now`.
    pub fn changes_to(&self, now: &Self) -> Vec<(PathBuf, Change)> {
        let gone = self
            .0
            .keys()
            .filter(|path| !now.0.contains_key(*path))
            .map(|path| (path.clone(), Change::Deleted));
        let come = now
            .0
            .iter()
            .filter_map(|(path, modified)| match self.0.get(path) {
                None => Some((path.clone(), Change::Created)),
                Some(before) if before != modified => Some((path.clone(), Change::Changed)),
                Some(_) => None,
            });
        gone.chain(come).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn files(entries: &[(&str, u64)]) -> ProjectFiles {
        ProjectFiles(
            entries
                .iter()
                .map(|(path, second)| {
                    let time = SystemTime::UNIX_EPOCH + Duration::from_secs(*second);
                    (PathBuf::from(path), time)
                })
                .collect(),
        )
    }

    #[test]
    fn names_what_came_changed_and_went() {
        let before = files(&[("a.php", 1), ("b.php", 1), ("c.php", 1)]);
        let now = files(&[("a.php", 1), ("b.php", 2), ("d.php", 1)]);

        let changes = before.changes_to(&now);

        assert_eq!(
            changes,
            [
                ("c.php".into(), Change::Deleted),
                ("b.php".into(), Change::Changed),
                ("d.php".into(), Change::Created),
            ]
        );
    }

    #[test]
    fn leaves_out_foreign_packages_hidden_folders_and_builds() {
        let root = std::env::temp_dir().join(format!("tower-disk-{}", std::process::id()));
        for folder in ["src", "vendor/x", ".git", "target/debug"] {
            fs::create_dir_all(root.join(folder)).unwrap();
        }
        for file in [
            "src/A.php",
            "src/a.txt",
            "vendor/x/B.php",
            ".git/C.php",
            "target/CACHEDIR.TAG",
            "target/debug/D.php",
        ] {
            fs::write(root.join(file), "").unwrap();
        }

        let found = ProjectFiles::read(&root, &["php"]);

        fs::remove_dir_all(&root).unwrap();
        assert_eq!(
            found.0.into_keys().collect::<Vec<_>>(),
            [root.join("src/A.php")]
        );
    }
}
