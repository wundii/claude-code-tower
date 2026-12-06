//! The Claude accounts Tower knows. An account is a config folder of Claude Code with a name:
//! `main` is Claude Code's own folder (`~/.claude`) and is always there, the others are
//! folders the user added. A session runs in the folder of its account, which Claude Code is
//! told through `CLAUDE_CONFIG_DIR`.

use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::file_system::FileSystem;
use crate::usage::MAIN_ACCOUNT;

/// An account as the UI shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    /// The name the account is known by. No two accounts share one.
    pub name: String,
    /// The config folder of Claude Code that belongs to the account.
    pub folder: String,
    /// The account of Claude Code's own folder. It cannot be removed.
    pub main: bool,
}

/// Why an account could not be added or removed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum AccountError {
    /// An account needs a name.
    BlankName,
    /// Another account has this name already.
    NameTaken,
    /// The path is not an existing folder.
    NotAFolder { path: String },
    /// The folder belongs to another account already.
    FolderTaken,
    /// The account of Claude Code's own folder stays.
    Main,
    /// Sessions of Tower still run on the account. They have to be closed first.
    InUse,
    /// Tower knows no account with this name.
    Unknown,
    /// Tower's own file with the accounts could not be written.
    Storage { reason: String },
}

impl fmt::Display for AccountError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            AccountError::BlankName => write!(formatter, "the account has no name"),
            AccountError::NameTaken => write!(formatter, "another account has this name"),
            AccountError::NotAFolder { path } => write!(formatter, "`{path}` is not a folder"),
            AccountError::FolderTaken => {
                write!(formatter, "the folder belongs to another account")
            }
            AccountError::Main => write!(formatter, "the main account cannot be removed"),
            AccountError::InUse => write!(formatter, "sessions still use the account"),
            AccountError::Unknown => write!(formatter, "there is no such account"),
            AccountError::Storage { reason } => {
                write!(formatter, "the accounts cannot be stored: {reason}")
            }
        }
    }
}

impl std::error::Error for AccountError {}

/// An account the user added, as it stands in Tower's file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Added {
    name: String,
    folder: PathBuf,
}

/// The accounts: `main` first, then the added ones in the order they were added. Every change
/// is written to Tower's file at once.
pub struct Accounts {
    file_system: Arc<dyn FileSystem>,
    /// Where the added accounts are kept. Without a file they last as long as Tower runs.
    file: Option<PathBuf>,
    /// Claude Code's own folder, the folder of `main`.
    main_folder: PathBuf,
    added: Mutex<Vec<Added>>,
}

impl Accounts {
    /// Reads the added accounts from Tower's file. A file that is missing or broken means:
    /// only `main`.
    pub fn load(file_system: Arc<dyn FileSystem>, file: PathBuf, main_folder: PathBuf) -> Self {
        let added: Vec<Added> = file_system
            .read_text(&file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();

        // A file changed by hand must not bring a second `main` or a name twice.
        let mut sound: Vec<Added> = Vec::new();
        for account in added {
            let name_is_free = !same_name(&account.name, MAIN_ACCOUNT)
                && !sound
                    .iter()
                    .any(|known| same_name(&known.name, &account.name));
            if name_is_free && !account.name.trim().is_empty() {
                sound.push(account);
            }
        }

        Self {
            file_system,
            file: Some(file),
            main_folder,
            added: Mutex::new(sound),
        }
    }

    /// Only `main`, and nothing is kept in a file.
    pub fn only_main(file_system: Arc<dyn FileSystem>, main_folder: PathBuf) -> Self {
        Self {
            file_system,
            file: None,
            main_folder,
            added: Mutex::new(Vec::new()),
        }
    }

    /// All accounts, `main` first.
    pub fn list(&self) -> Vec<Account> {
        let main = Account {
            name: MAIN_ACCOUNT.to_string(),
            folder: self.main_folder.to_string_lossy().into_owned(),
            main: true,
        };
        let added = self.lock();
        let others = added.iter().map(|account| Account {
            name: account.name.clone(),
            folder: account.folder.to_string_lossy().into_owned(),
            main: false,
        });

        std::iter::once(main).chain(others).collect()
    }

    /// Adds an account with this name for the config folder.
    ///
    /// # Errors
    ///
    /// Fails if the name is blank or taken, if the path is not an existing folder or belongs
    /// to another account, or if the accounts cannot be stored.
    pub fn add(&self, name: &str, folder: &Path) -> Result<Account, AccountError> {
        let name = name.trim();
        if name.is_empty() {
            return Err(AccountError::BlankName);
        }

        let mut added = self.lock();
        let name_taken = same_name(name, MAIN_ACCOUNT)
            || added.iter().any(|account| same_name(&account.name, name));
        if name_taken {
            return Err(AccountError::NameTaken);
        }
        if !self.file_system.is_folder(folder) {
            return Err(AccountError::NotAFolder {
                path: folder.to_string_lossy().into_owned(),
            });
        }
        // Two names for one folder would count the same limits twice.
        let folder_taken =
            folder == self.main_folder || added.iter().any(|account| account.folder == folder);
        if folder_taken {
            return Err(AccountError::FolderTaken);
        }

        added.push(Added {
            name: name.to_string(),
            folder: folder.to_path_buf(),
        });
        if let Err(error) = self.write(&added) {
            added.pop();
            return Err(error);
        }

        Ok(Account {
            name: name.to_string(),
            folder: folder.to_string_lossy().into_owned(),
            main: false,
        })
    }

    /// Takes the account out of Tower. Its folder is not touched.
    ///
    /// # Errors
    ///
    /// Fails for `main`, for a name Tower does not know, or if the accounts cannot be stored.
    pub fn remove(&self, name: &str) -> Result<(), AccountError> {
        if name == MAIN_ACCOUNT {
            return Err(AccountError::Main);
        }

        let mut added = self.lock();
        let position = added
            .iter()
            .position(|account| account.name == name)
            .ok_or(AccountError::Unknown)?;
        let removed = added.remove(position);
        if let Err(error) = self.write(&added) {
            added.insert(position, removed);
            return Err(error);
        }

        Ok(())
    }

    /// Whether Tower knows an account with exactly this name.
    pub fn knows(&self, name: &str) -> bool {
        name == MAIN_ACCOUNT || self.lock().iter().any(|account| account.name == name)
    }

    /// The config folder of the account. For a name Tower does not know it is the folder of
    /// `main`: a session whose account is gone is still better read there than nowhere.
    pub fn folder(&self, name: &str) -> PathBuf {
        self.config_folder(name)
            .unwrap_or_else(|| self.main_folder.clone())
    }

    /// The folder a process of the account is pointed to with `CLAUDE_CONFIG_DIR`. `None` for
    /// `main` and for a name Tower does not know: such a process runs as Claude Code would
    /// without Tower.
    pub fn config_folder(&self, name: &str) -> Option<PathBuf> {
        self.lock()
            .iter()
            .find(|account| account.name == name)
            .map(|account| account.folder.clone())
    }

    fn write(&self, added: &[Added]) -> Result<(), AccountError> {
        let Some(file) = &self.file else {
            return Ok(());
        };
        let storage = |reason: String| AccountError::Storage { reason };
        let text =
            serde_json::to_string_pretty(added).map_err(|error| storage(error.to_string()))?;

        self.file_system
            .write_text(file, &text)
            .map_err(|error| storage(error.to_string()))
    }

    /// Locks, also after another thread panicked while holding the lock: every change to the
    /// accounts is complete or undone before the lock is released.
    fn lock(&self) -> MutexGuard<'_, Vec<Added>> {
        self.added.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Names that differ only in upper and lower case would be told apart by nobody.
fn same_name(one: &str, other: &str) -> bool {
    one.trim().to_lowercase() == other.trim().to_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    const FILE: &str = "/home/me/.config/tower/accounts.json";
    const MAIN_FOLDER: &str = "/home/me/.claude";
    const WORK_FOLDER: &str = "/home/me/.claude-work";

    fn files() -> Arc<MemoryFileSystem> {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder(MAIN_FOLDER);
        files.add_folder(WORK_FOLDER);
        files
    }

    fn load(files: &Arc<MemoryFileSystem>) -> Accounts {
        Accounts::load(
            files.clone(),
            PathBuf::from(FILE),
            PathBuf::from(MAIN_FOLDER),
        )
    }

    fn names(accounts: &Accounts) -> Vec<String> {
        accounts
            .list()
            .into_iter()
            .map(|account| account.name)
            .collect()
    }

    #[test]
    fn without_a_file_there_is_only_main_in_claude_codes_own_folder() {
        let accounts = load(&files());

        assert_eq!(
            accounts.list(),
            [Account {
                name: "main".to_string(),
                folder: MAIN_FOLDER.to_string(),
                main: true,
            }]
        );
    }

    #[test]
    fn an_added_account_comes_after_main_and_is_back_after_a_restart() {
        let files = files();
        let accounts = load(&files);

        let added = accounts.add("  work ", Path::new(WORK_FOLDER)).unwrap();

        assert_eq!(added.name, "work");
        assert!(!added.main);
        assert_eq!(names(&accounts), ["main", "work"]);
        assert_eq!(load(&files).list(), accounts.list());
    }

    #[test]
    fn an_account_needs_a_name() {
        let accounts = load(&files());

        let result = accounts.add("  ", Path::new(WORK_FOLDER));

        assert_eq!(result, Err(AccountError::BlankName));
    }

    #[test]
    fn no_two_accounts_share_a_name_whatever_the_case() {
        let files = files();
        files.add_folder("/home/me/.claude-other");
        let accounts = load(&files);
        accounts.add("work", Path::new(WORK_FOLDER)).unwrap();

        let again = accounts.add("Work", Path::new("/home/me/.claude-other"));
        let main = accounts.add("MAIN", Path::new("/home/me/.claude-other"));

        assert_eq!(again, Err(AccountError::NameTaken));
        assert_eq!(main, Err(AccountError::NameTaken));
        assert_eq!(names(&accounts), ["main", "work"]);
    }

    #[test]
    fn the_folder_of_an_account_has_to_exist() {
        let accounts = load(&files());

        let result = accounts.add("gone", Path::new("/home/me/.claude-gone"));

        assert_eq!(
            result,
            Err(AccountError::NotAFolder {
                path: "/home/me/.claude-gone".to_string()
            })
        );
    }

    #[test]
    fn no_two_accounts_share_a_folder() {
        let accounts = load(&files());
        accounts.add("work", Path::new(WORK_FOLDER)).unwrap();

        let same_as_work = accounts.add("second", Path::new(WORK_FOLDER));
        let same_as_main = accounts.add("third", Path::new(MAIN_FOLDER));

        assert_eq!(same_as_work, Err(AccountError::FolderTaken));
        assert_eq!(same_as_main, Err(AccountError::FolderTaken));
    }

    #[test]
    fn a_removed_account_is_gone_also_after_a_restart() {
        let files = files();
        let accounts = load(&files);
        accounts.add("work", Path::new(WORK_FOLDER)).unwrap();

        accounts.remove("work").unwrap();

        assert_eq!(names(&accounts), ["main"]);
        assert_eq!(names(&load(&files)), ["main"]);
    }

    #[test]
    fn main_cannot_be_removed_and_an_unknown_account_neither() {
        let accounts = load(&files());

        assert_eq!(accounts.remove("main"), Err(AccountError::Main));
        assert_eq!(accounts.remove("nobody"), Err(AccountError::Unknown));
    }

    #[test]
    fn an_account_that_cannot_be_stored_is_not_added() {
        let files = files();
        let accounts = load(&files);
        files.refuse_writes();

        let result = accounts.add("work", Path::new(WORK_FOLDER));

        assert!(matches!(result, Err(AccountError::Storage { .. })));
        assert_eq!(names(&accounts), ["main"]);
    }

    #[test]
    fn an_account_whose_removal_cannot_be_stored_stays() {
        let files = files();
        let accounts = load(&files);
        accounts.add("work", Path::new(WORK_FOLDER)).unwrap();
        files.refuse_writes();

        let result = accounts.remove("work");

        assert!(matches!(result, Err(AccountError::Storage { .. })));
        assert_eq!(names(&accounts), ["main", "work"]);
    }

    #[test]
    fn only_an_added_account_points_its_processes_to_a_folder() {
        let accounts = load(&files());
        accounts.add("work", Path::new(WORK_FOLDER)).unwrap();

        assert_eq!(
            accounts.config_folder("work"),
            Some(PathBuf::from(WORK_FOLDER))
        );
        assert_eq!(accounts.config_folder("main"), None);
        assert_eq!(accounts.config_folder("nobody"), None);
    }

    #[test]
    fn an_unknown_account_is_read_in_the_folder_of_main() {
        let accounts = load(&files());
        accounts.add("work", Path::new(WORK_FOLDER)).unwrap();

        assert_eq!(accounts.folder("work"), PathBuf::from(WORK_FOLDER));
        assert_eq!(accounts.folder("main"), PathBuf::from(MAIN_FOLDER));
        assert_eq!(accounts.folder("nobody"), PathBuf::from(MAIN_FOLDER));
        assert!(accounts.knows("work"));
        assert!(!accounts.knows("nobody"));
    }

    #[test]
    fn a_broken_file_means_only_main() {
        let files = files();
        files.add_file(FILE, "not json");

        assert_eq!(names(&load(&files)), ["main"]);
    }

    #[test]
    fn a_file_changed_by_hand_brings_no_name_twice_and_no_second_main() {
        let files = files();
        files.add_file(
            FILE,
            r#"[{"name":"work","folder":"/a"},{"name":"Work","folder":"/b"},
                {"name":"main","folder":"/c"},{"name":" ","folder":"/d"}]"#,
        );

        let accounts = load(&files);

        assert_eq!(names(&accounts), ["main", "work"]);
        assert_eq!(accounts.folder("work"), PathBuf::from("/a"));
    }

    #[test]
    fn without_a_file_added_accounts_last_while_tower_runs() {
        let files = files();
        let accounts = Accounts::only_main(files.clone(), PathBuf::from(MAIN_FOLDER));

        accounts.add("work", Path::new(WORK_FOLDER)).unwrap();

        assert_eq!(names(&accounts), ["main", "work"]);
        assert_eq!(files.read_text(Path::new(FILE)).unwrap(), None);
    }
}
