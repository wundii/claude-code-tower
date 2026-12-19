//! What the core does to learn the usage of an account when the user asks for it: it asks
//! Claude Code with the command `/usage` outside of any session and books the answer like
//! a report after a turn.

use std::sync::Arc;

use super::Core;
use crate::claude_question::Question;
use crate::usage::{AccountUsage, UsageError};
use crate::usage_text;
use crate::wall_clock::WallClock;

/// The command of Claude Code that prints how much of the limits is used. It answers
/// without its model and without cost.
const USAGE_COMMAND: &str = "/usage";

impl Core {
    /// Hands in the clocks of the user's place: Claude Code writes the time a limit starts
    /// anew as they show it. Without them no answer to `/usage` can be read.
    #[must_use]
    pub fn with_wall_clock(mut self, wall_clock: Arc<dyn WallClock>) -> Self {
        self.wall_clock = wall_clock;
        self
    }

    /// Asks Claude Code how much of the account's limits is used right now (seconds since
    /// 1970), books the answer, keeps it for the next start, tells the UI and gives what is
    /// known about the account now. A limit the answer does not name stays as it was.
    ///
    /// # Errors
    ///
    /// Fails if Tower knows no such account, if Claude Code cannot be asked, or if its
    /// answer names no limit Tower can read.
    pub fn refresh_usage(
        &self,
        account: &str,
        now_seconds: u32,
    ) -> Result<AccountUsage, UsageError> {
        if !self.accounts.knows(account) {
            return Err(UsageError::UnknownAccount);
        }

        let question = Question {
            // Tower's own folder is no project, so the question shows up in none.
            folder: self.data_folder.clone(),
            config_folder: self.accounts.config_folder(account),
            command: USAGE_COMMAND.to_string(),
            resume: None,
        };
        let answer = self
            .claude
            .ask(&question)
            .map_err(|error| UsageError::NotAsked {
                reason: error.to_string(),
            })?;
        let report = usage_text::report(&answer, now_seconds, self.wall_clock.as_ref())
            .ok_or(UsageError::NotUnderstood)?;

        Ok(self.sessions.book_usage(account, &report).at(now_seconds))
    }
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};
    use std::sync::Arc;

    use chrono::FixedOffset;

    use super::*;
    use crate::core::Outside;
    use crate::environment::Environment;
    use crate::file_system::{FileSystem, MemoryFileSystem};
    use crate::running_sessions::FixedRunningSessions;
    use crate::session::testing::{FakeClaude, RecordedEvents};
    use crate::usage::Limit;
    use crate::wall_clock::ZoneClock;

    const WORK_FOLDER: &str = "/home/me/.claude-work";
    const USAGE_FILE: &str = "/home/me/.config/tower/usage.json";
    /// 2026-12-06 17:00 where the clocks are one hour ahead of UTC.
    const NOW: u32 = 1_796_572_800;
    /// 20:09 on the same day there.
    const EVENING: u32 = NOW + 3 * 3600 + 9 * 60;
    /// 04:00 on 2026-12-13 there.
    const NEXT_WEEK: u32 = NOW + 6 * 24 * 3600 + 11 * 3600;
    const ANSWER: &str = "Current session: 42% used · resets Dec 6, 8:09pm (Europe/Berlin)\n\
        Current week (all models): 7% used · resets Dec 13, 4am (Europe/Berlin)\n";

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    struct Started {
        core: Core,
        claude: Arc<FakeClaude>,
        events: Arc<RecordedEvents>,
        files: Arc<MemoryFileSystem>,
    }

    fn start_with(files: Arc<MemoryFileSystem>) -> Started {
        let claude = Arc::new(FakeClaude::new());
        let events = Arc::new(RecordedEvents::default());
        let outside = Outside {
            file_system: files.clone(),
            running_sessions: Arc::new(FixedRunningSessions::default()),
            claude: claude.clone(),
            git: Arc::new(crate::git_stash::FakeGit::new()),
            programs: Arc::new(crate::programs::RecordingPrograms::default()),
            terminals: Arc::new(crate::terminal::NoTerminals),
            session_events: events.clone(),
            new_session_id: Arc::new(|| "new-id".to_string()),
            now: Arc::new(|| NOW),
        };
        let one_hour_ahead = ZoneClock(FixedOffset::east_opt(3600).unwrap());
        let core = Core::start(&Home, outside, "1.0.0")
            .unwrap()
            .with_wall_clock(Arc::new(one_hour_ahead));

        Started {
            core,
            claude,
            events,
            files,
        }
    }

    fn start() -> Started {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder(WORK_FOLDER);

        start_with(files)
    }

    fn limit_of(used_percent: u8, resets_at_seconds: u32) -> Limit {
        Limit {
            used_percent,
            resets_at_seconds,
        }
    }

    #[test]
    fn asks_claude_code_and_gives_the_usage_of_the_account() {
        let started = start();
        started.claude.answer_with(ANSWER);

        let usage = started.core.refresh_usage("main", NOW).unwrap();

        assert_eq!(usage.account, "main");
        assert_eq!(usage.five_hour, Some(limit_of(42, EVENING)));
        assert_eq!(usage.seven_day, Some(limit_of(7, NEXT_WEEK)));
        assert_eq!(started.core.usage(NOW), [usage]);
    }

    #[test]
    fn the_question_is_the_usage_command_in_towers_folder_and_starts_no_session() {
        let started = start();
        started.claude.answer_with(ANSWER);

        started.core.refresh_usage("main", NOW).unwrap();

        assert_eq!(
            started.claude.asked(),
            [Question {
                folder: PathBuf::from("/home/me/.config/tower"),
                config_folder: None,
                command: "/usage".to_string(),
                resume: None,
            }]
        );
        assert_eq!(started.claude.launches(), []);
        assert_eq!(started.core.sessions(), []);
    }

    #[test]
    fn another_account_is_asked_in_its_config_folder_and_booked_on_its_name() {
        let started = start();
        started.claude.answer_with(ANSWER);
        let core = &started.core;
        core.add_account("work", Path::new(WORK_FOLDER)).unwrap();

        let usage = core.refresh_usage("work", NOW).unwrap();

        assert_eq!(usage.account, "work");
        assert_eq!(
            started.claude.asked()[0].config_folder,
            Some(PathBuf::from(WORK_FOLDER))
        );
        let known: Vec<String> = core
            .usage(NOW)
            .into_iter()
            .map(|usage| usage.account)
            .collect();
        assert_eq!(known, ["work"]);
    }

    #[test]
    fn the_ui_is_told_and_the_usage_is_kept_for_the_next_start() {
        let started = start();
        started.claude.answer_with(ANSWER);

        let usage = started.core.refresh_usage("main", NOW).unwrap();

        assert_eq!(started.events.usage.lock().unwrap().as_slice(), [usage]);
        assert!(started.files.read_text(Path::new(USAGE_FILE)).is_ok());
        let after_restart = start_with(started.files.clone());
        assert_eq!(after_restart.core.usage(NOW), started.core.usage(NOW));
    }

    #[test]
    fn a_limit_the_answer_does_not_name_stays_as_it_was() {
        let started = start();
        started.claude.answer_with(ANSWER);
        started.core.refresh_usage("main", NOW).unwrap();
        started
            .claude
            .answer_with("Current session: 50% used · resets 8:09pm");

        let usage = started.core.refresh_usage("main", NOW).unwrap();

        assert_eq!(usage.five_hour, Some(limit_of(50, EVENING)));
        assert_eq!(usage.seven_day, Some(limit_of(7, NEXT_WEEK)));
    }

    #[test]
    fn fails_if_claude_code_cannot_be_started() {
        let started = start();
        started.claude.refuse_to_start();

        let result = started.core.refresh_usage("main", NOW);

        assert_eq!(
            result,
            Err(UsageError::NotAsked {
                reason: "claude not found".to_string()
            })
        );
        assert_eq!(started.events.usage.lock().unwrap().as_slice(), []);
    }

    #[test]
    fn fails_if_the_answer_names_no_limit_and_keeps_what_was_known() {
        let started = start();
        started.claude.answer_with(ANSWER);
        let known = started.core.refresh_usage("main", NOW).unwrap();
        started.claude.answer_with("Unknown command: /usage");

        let result = started.core.refresh_usage("main", NOW);

        assert_eq!(result, Err(UsageError::NotUnderstood));
        assert_eq!(started.core.usage(NOW), [known]);
    }

    #[test]
    fn fails_for_an_account_tower_does_not_know_without_asking() {
        let started = start();
        started.claude.answer_with(ANSWER);

        let result = started.core.refresh_usage("gone", NOW);

        assert_eq!(result, Err(UsageError::UnknownAccount));
        assert_eq!(started.claude.asked(), []);
    }

    #[test]
    fn without_the_clocks_of_the_users_place_no_answer_can_be_read() {
        let files = Arc::new(MemoryFileSystem::new());
        let started = start_with(files);
        let core = started
            .core
            .with_wall_clock(Arc::new(crate::wall_clock::NoWallClock));
        started.claude.answer_with(ANSWER);

        assert_eq!(
            core.refresh_usage("main", NOW),
            Err(UsageError::NotUnderstood)
        );
    }
}
