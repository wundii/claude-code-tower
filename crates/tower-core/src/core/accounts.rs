//! What the core does with accounts: the user adds and removes them, and picks one for a
//! session.

use std::path::Path;

use super::Core;
use crate::accounts::{Account, AccountError};
use crate::resume::ResumableSession;
use crate::session::Session;
use crate::usage::{AccountUsage, MAIN_ACCOUNT};

impl Core {
    /// All accounts, `main` first.
    pub fn accounts(&self) -> Vec<Account> {
        self.accounts.list()
    }

    /// Adds an account with this name for a config folder of Claude Code.
    ///
    /// # Errors
    ///
    /// Fails if the name is blank or taken, if the path is not an existing folder or belongs
    /// to another account, or if the accounts cannot be stored.
    pub fn add_account(&self, name: &str, folder: &Path) -> Result<Account, AccountError> {
        self.accounts.add(name, folder)
    }

    /// Takes the account out of Tower, with what is known about its limits. Its folder is
    /// not touched.
    ///
    /// # Errors
    ///
    /// Fails for `main`, for a name Tower does not know, while sessions run on the account,
    /// or if the accounts cannot be stored.
    pub fn remove_account(&self, name: &str) -> Result<(), AccountError> {
        if name != MAIN_ACCOUNT && self.sessions.uses_account(name) {
            return Err(AccountError::InUse);
        }

        self.accounts.remove(name)?;
        self.sessions.forget_usage(name);

        Ok(())
    }

    /// The earlier sessions of the project folder on the given account that can be taken up
    /// again, the most recent first. Without an account those of `main`.
    pub fn resumable_sessions_on(
        &self,
        account: Option<&str>,
        project: &Path,
    ) -> Vec<ResumableSession> {
        self.resumable
            .for_account(self.known_account(account))
            .list(project, &self.sessions.ids())
    }

    /// Opens a session that begins empty in the project folder, on the given account and
    /// with the chosen model. Without an account it runs on `main`, without a model Claude
    /// Code's settings decide.
    pub fn start_fresh_session_on(
        &self,
        account: Option<&str>,
        project: &Path,
        model: Option<&str>,
    ) -> Session {
        self.sessions
            .start_fresh_on(self.known_account(account), project, model)
    }

    /// Opens an earlier session of the project folder on the given account, with its
    /// conversation so far. Without an account it is one of `main`.
    pub fn resume_session_on(
        &self,
        account: Option<&str>,
        project: &Path,
        session_id: &str,
        title: &str,
    ) -> Session {
        self.sessions
            .resume_on(self.known_account(account), project, session_id, title)
    }

    /// The usage of the accounts Tower knows, in the order of the accounts.
    pub(super) fn in_account_order(&self, usage: &[AccountUsage]) -> Vec<AccountUsage> {
        self.accounts
            .list()
            .iter()
            .filter_map(|account| usage.iter().find(|known| known.account == account.name))
            .cloned()
            .collect()
    }

    /// The account with this name. It is `main` if none is named, and also if Tower knows no
    /// account with this name: it may have been removed while the user was picking it.
    fn known_account<'a>(&self, account: Option<&'a str>) -> &'a str {
        account
            .filter(|name| self.accounts.knows(name))
            .unwrap_or(MAIN_ACCOUNT)
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicU32, Ordering};

    use super::*;
    use crate::core::Outside;
    use crate::environment::Environment;
    use crate::file_system::{FileSystem, MemoryFileSystem};
    use crate::running_sessions::FixedRunningSessions;
    use crate::session::testing::{FakeClaude, RecordedEvents};

    const WORK_FOLDER: &str = "/home/me/.claude-work";
    const PROJECT: &str = "/work/tower";
    const TITLE: &str = "{\"type\":\"ai-title\",\"aiTitle\":\"Earlier\"}";
    const USAGE: &str = r#"{"type":"rate_limit_event","rate_limit_info":{"unifiedWindows":{"five_hour":{"utilization":0.7,"resetsAt":500}}}}"#;

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    struct Started {
        core: Core,
        claude: Arc<FakeClaude>,
    }

    fn start(files: &Arc<MemoryFileSystem>) -> Started {
        let claude = Arc::new(FakeClaude::new());
        let counter = AtomicU32::new(0);
        let outside = Outside {
            file_system: files.clone(),
            running_sessions: Arc::new(FixedRunningSessions::default()),
            claude: claude.clone(),
            git: Arc::new(crate::git_stash::FakeGit::new()),
            programs: Arc::new(crate::programs::RecordingPrograms::default()),
            terminals: Arc::new(crate::terminal::NoTerminals),
            session_events: Arc::new(RecordedEvents::default()),
            new_session_id: Arc::new(move || {
                format!("id-{}", counter.fetch_add(1, Ordering::SeqCst) + 1)
            }),
            now: Arc::new(|| 0),
        };

        Started {
            core: Core::start(&Home, outside, "1.0.0").unwrap(),
            claude,
        }
    }

    fn files() -> Arc<MemoryFileSystem> {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder(WORK_FOLDER);
        files
    }

    fn names(core: &Core) -> Vec<String> {
        core.accounts()
            .into_iter()
            .map(|account| account.name)
            .collect()
    }

    #[test]
    fn main_is_claude_codes_own_folder() {
        let started = start(&files());

        let accounts = started.core.accounts();

        assert_eq!(accounts.len(), 1);
        assert_eq!(accounts[0].name, "main");
        assert_eq!(accounts[0].folder, "/home/me/.claude");
    }

    #[test]
    fn accounts_are_kept_in_towers_folder_and_survive_a_restart() {
        let files = files();
        let started = start(&files);

        started
            .core
            .add_account("work", Path::new(WORK_FOLDER))
            .unwrap();

        let file = PathBuf::from("/home/me/.config/tower/accounts.json");
        assert!(files.read_text(&file).unwrap().is_some());
        assert_eq!(names(&start(&files).core), ["main", "work"]);
    }

    #[test]
    fn an_account_with_a_session_cannot_be_removed() {
        let started = start(&files());
        let core = &started.core;
        core.add_account("work", Path::new(WORK_FOLDER)).unwrap();
        let session = core.start_fresh_session_on(Some("work"), Path::new(PROJECT), None);

        let refused = core.remove_account("work");

        assert_eq!(refused, Err(AccountError::InUse));
        assert_eq!(names(core), ["main", "work"]);

        core.close_session(&session.id, false).unwrap();

        assert_eq!(core.remove_account("work"), Ok(()));
        assert_eq!(names(core), ["main"]);
    }

    #[test]
    fn main_cannot_be_removed_even_without_sessions() {
        let started = start(&files());

        assert_eq!(started.core.remove_account("main"), Err(AccountError::Main));
    }

    #[test]
    fn a_session_on_an_account_runs_in_the_folder_of_that_account() {
        let started = start(&files());
        let core = &started.core;
        core.add_account("work", Path::new(WORK_FOLDER)).unwrap();
        let session = core.start_fresh_session_on(Some("work"), Path::new(PROJECT), None);

        core.send_message(&session.id, "Hello").unwrap();

        assert_eq!(
            started.claude.launches()[0].config_folder,
            Some(PathBuf::from(WORK_FOLDER))
        );
    }

    #[test]
    fn a_session_on_an_account_tower_does_not_know_runs_on_main() {
        let started = start(&files());
        let core = &started.core;
        let session = core.start_fresh_session_on(Some("gone"), Path::new(PROJECT), None);

        core.send_message(&session.id, "Hello").unwrap();

        assert_eq!(started.claude.launches()[0].config_folder, None);
        assert_eq!(core.remove_account("gone"), Err(AccountError::Unknown));
    }

    #[test]
    fn the_resumable_sessions_are_those_of_the_chosen_account() {
        let files = files();
        files.add_file("/home/me/.claude/projects/-work-tower/aaa.jsonl", TITLE);
        files.add_file(
            format!("{WORK_FOLDER}/projects/-work-tower/bbb.jsonl"),
            TITLE,
        );
        let started = start(&files);
        let core = &started.core;
        core.add_account("work", Path::new(WORK_FOLDER)).unwrap();

        let on_main = core.resumable_sessions_on(Some("main"), Path::new(PROJECT));
        let on_work = core.resumable_sessions_on(Some("work"), Path::new(PROJECT));

        assert_eq!(on_main.len(), 1);
        assert_eq!(on_main[0].session_id, "aaa");
        assert_eq!(on_work.len(), 1);
        assert_eq!(on_work[0].session_id, "bbb");
    }

    #[test]
    fn the_timeline_of_a_project_holds_the_sessions_of_all_accounts_once() {
        let files = files();
        let change = |file: &str| {
            format!(
                "{TITLE}\n{}\n",
                serde_json::json!({"type": "assistant", "timestamp": "2026-12-05T16:20:00.000Z",
                    "message": {"content": [{"type": "tool_use", "id": "t1", "name": "Write",
                        "input": {"file_path": file, "content": "x"}}]}})
            )
        };
        // The folder of `work` was copied from that of `main`: `aaa` is in both.
        files.add_file(
            "/home/me/.claude/projects/-work-tower/aaa.jsonl",
            &change("/work/tower/a.txt"),
        );
        files.add_file(
            format!("{WORK_FOLDER}/projects/-work-tower/aaa.jsonl"),
            &change("/work/tower/a.txt"),
        );
        files.add_file(
            format!("{WORK_FOLDER}/projects/-work-tower/bbb.jsonl"),
            &change("/work/tower/b.txt"),
        );
        let started = start(&files);
        let core = &started.core;
        core.add_account("work", Path::new(WORK_FOLDER)).unwrap();

        let timeline = core.project_timeline(Path::new(PROJECT));

        let mut sessions: Vec<&str> = timeline
            .iter()
            .map(|entry| entry.session_id.as_str())
            .collect();
        sessions.sort_unstable();
        assert_eq!(sessions, ["aaa", "bbb"]);
    }

    #[test]
    fn the_usage_comes_in_the_order_of_the_accounts_and_goes_with_its_account() {
        let started = start(&files());
        let core = &started.core;
        core.add_account("work", Path::new(WORK_FOLDER)).unwrap();
        let on_work = core.start_fresh_session_on(Some("work"), Path::new(PROJECT), None);
        core.send_message(&on_work.id, "Hello").unwrap();
        started.claude.print(USAGE);
        let on_main = core.start_fresh_session(Path::new(PROJECT));
        core.send_message(&on_main.id, "Hello").unwrap();
        started.claude.print(USAGE);

        let accounts: Vec<String> = core
            .usage(0)
            .into_iter()
            .map(|usage| usage.account)
            .collect();
        assert_eq!(accounts, ["main", "work"]);

        core.close_session(&on_work.id, true).unwrap();
        core.remove_account("work").unwrap();

        assert_eq!(core.usage(0).len(), 1);
        assert_eq!(core.usage(0)[0].account, "main");
    }
}
