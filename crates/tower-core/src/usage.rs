//! How much of the limits of a Claude account is used: the five-hour limit, the weekly limit
//! and the weekly limits of single models, each with the time it starts anew.
//!
//! Claude Code reports this after every turn of a session Tower runs (`rate_limit_event`),
//! and prints it when asked with the command `/usage` (see `usage_text`). Tower keeps the
//! last report in a file for the next start.

use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

/// The account of Claude Code's own folder (`~/.claude`). A session runs on it unless the user
/// picks another one (see `accounts`).
pub const MAIN_ACCOUNT: &str = "main";

/// One limit of an account.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Limit {
    /// How much is used, from 0 to 100.
    pub used_percent: u8,
    /// When the limit starts anew, in seconds since 1970 (UTC).
    pub resets_at_seconds: u32,
}

/// The weekly limit of a single model, which `/usage` names on a line of its own
/// (`Current week (Fable): 100% used · …`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ModelLimit {
    /// The model in lower case, as `--model` takes it: `fable`.
    pub model: String,
    pub limit: Limit,
}

/// The limits of one account, as far as they are known.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AccountUsage {
    /// The name the account is known by, `main` for Claude Code's own folder.
    pub account: String,
    pub five_hour: Option<Limit>,
    pub seven_day: Option<Limit>,
    /// The weekly limits of single models, as the last answer to `/usage` named them.
    #[serde(default)]
    pub models: Vec<ModelLimit>,
}

impl AccountUsage {
    /// An account nothing is known about yet.
    pub fn unknown(account: &str) -> Self {
        Self {
            account: account.to_string(),
            five_hour: None,
            seven_day: None,
            models: Vec::new(),
        }
    }

    /// Takes in a newer report. A limit the report does not mention stays as it was; the
    /// limits of models are replaced by those of a report that speaks of them.
    pub fn update(&mut self, report: &UsageReport) {
        self.five_hour = report.five_hour.or(self.five_hour);
        self.seven_day = report.seven_day.or(self.seven_day);
        if let Some(models) = &report.models {
            self.models.clone_from(models);
        }
    }

    /// The usage as it holds at the given time: a limit whose window is over has started
    /// anew, so what was used of it says nothing any more.
    #[must_use]
    pub fn at(&self, now_seconds: u32) -> Self {
        let still_runs = |limit: &Limit| limit.resets_at_seconds > now_seconds;

        Self {
            account: self.account.clone(),
            five_hour: self.five_hour.filter(still_runs),
            seven_day: self.seven_day.filter(still_runs),
            models: self
                .models
                .iter()
                .filter(|model| still_runs(&model.limit))
                .cloned()
                .collect(),
        }
    }

    /// Whether any limit is known.
    pub fn is_known(&self) -> bool {
        self.five_hour.is_some() || self.seven_day.is_some()
    }
}

/// What Claude Code said last about the limits of each account.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct UsageBook {
    accounts: Vec<AccountUsage>,
}

impl UsageBook {
    /// Reads the book from the text of its file. A text of another shape is an empty book.
    /// The file held one account only before Tower knew several; that shape is still read.
    pub fn parse(text: &str) -> Self {
        if let Ok(accounts) = serde_json::from_str::<Vec<AccountUsage>>(text) {
            return Self { accounts };
        }

        Self {
            accounts: serde_json::from_str::<AccountUsage>(text)
                .into_iter()
                .collect(),
        }
    }

    /// The text of the book's file.
    ///
    /// # Errors
    ///
    /// Fails if the book cannot be written as JSON.
    pub fn render(&self) -> serde_json::Result<String> {
        serde_json::to_string_pretty(&self.accounts)
    }

    /// Books a report on the account and gives what is known about that account now.
    pub fn take(&mut self, account: &str, report: &UsageReport) -> AccountUsage {
        let position = self
            .accounts
            .iter()
            .position(|usage| usage.account == account)
            .unwrap_or_else(|| {
                self.accounts.push(AccountUsage::unknown(account));
                self.accounts.len() - 1
            });
        let usage = &mut self.accounts[position];
        usage.update(report);

        usage.clone()
    }

    /// The usage of every account something is known about at the given time.
    pub fn at(&self, now_seconds: u32) -> Vec<AccountUsage> {
        self.accounts
            .iter()
            .map(|usage| usage.at(now_seconds))
            .filter(AccountUsage::is_known)
            .collect()
    }

    /// Drops what is known about the account, for when the account is gone.
    pub fn forget(&mut self, account: &str) {
        self.accounts.retain(|usage| usage.account != account);
    }
}

/// Why the usage of an account could not be asked for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum UsageError {
    /// Tower knows no account with this name.
    UnknownAccount,
    /// Claude Code could not be started or did not answer in time.
    NotAsked { reason: String },
    /// The answer of Claude Code names no limit Tower can read, e.g. because the account
    /// has no subscription or is not signed in.
    NotUnderstood,
}

impl fmt::Display for UsageError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            UsageError::UnknownAccount => write!(formatter, "there is no such account"),
            UsageError::NotAsked { reason } => {
                write!(
                    formatter,
                    "Claude Code could not be asked for the usage: {reason}"
                )
            }
            UsageError::NotUnderstood => {
                write!(formatter, "the answer of Claude Code names no limit")
            }
        }
    }
}

impl std::error::Error for UsageError {}

/// What Claude Code says about the limits at one time: in a `rate_limit_event` after a turn,
/// or in its answer to `/usage`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UsageReport {
    pub five_hour: Option<Limit>,
    pub seven_day: Option<Limit>,
    /// The weekly limits of single models; `None` where the report does not speak of them,
    /// as a `rate_limit_event` does not.
    pub models: Option<Vec<ModelLimit>>,
}

/// Reads a `rate_limit_event`. `None` if it names no limit Tower knows.
pub fn report(event: &Value) -> Option<UsageReport> {
    let windows = &event["rate_limit_info"]["unifiedWindows"];
    let report = UsageReport {
        five_hour: limit(&windows["five_hour"]),
        seven_day: limit(&windows["seven_day"]),
        models: None,
    };

    (report.five_hour.is_some() || report.seven_day.is_some()).then_some(report)
}

/// Claude Code gives the used share as a fraction from 0 to 1.
fn limit(window: &Value) -> Option<Limit> {
    let used = window["utilization"].as_f64()?;
    let resets_at = window["resetsAt"].as_u64()?;
    let percent = (used * 100.0).round().clamp(0.0, 100.0);

    Some(Limit {
        // The value is between 0 and 100 after the clamp.
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        used_percent: percent as u8,
        resets_at_seconds: u32::try_from(resets_at).ok()?,
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn event() -> Value {
        json!({"type": "rate_limit_event", "rate_limit_info": {
            "status": "allowed", "rateLimitType": "five_hour", "resetsAt": 1_796_560_800,
            "unifiedWindows": {
                "five_hour": {"utilization": 0.3, "resetsAt": 1_796_560_800, "status": "allowed"},
                "seven_day": {"utilization": 0.046, "resetsAt": 1_797_130_800, "status": "allowed"}}}})
    }

    fn limit_of(used_percent: u8, resets_at_seconds: u32) -> Limit {
        Limit {
            used_percent,
            resets_at_seconds,
        }
    }

    #[test]
    fn reads_both_limits_as_percent_with_their_reset() {
        let report = report(&event()).unwrap();

        assert_eq!(report.five_hour, Some(limit_of(30, 1_796_560_800)));
        assert_eq!(report.seven_day, Some(limit_of(5, 1_797_130_800)));
    }

    #[test]
    fn a_share_above_one_counts_as_all_used() {
        let mut event = event();
        event["rate_limit_info"]["unifiedWindows"]["five_hour"]["utilization"] = json!(1.2);

        let report = report(&event).unwrap();

        assert_eq!(report.five_hour.map(|limit| limit.used_percent), Some(100));
    }

    #[test]
    fn an_event_without_known_limits_is_no_report() {
        let event = json!({"type": "rate_limit_event", "rate_limit_info": {"status": "allowed"}});

        assert_eq!(report(&event), None);
    }

    #[test]
    fn a_limit_the_report_does_not_mention_stays_as_it_was() {
        let mut usage = AccountUsage::unknown(MAIN_ACCOUNT);
        usage.update(&UsageReport {
            five_hour: Some(limit_of(30, 100)),
            seven_day: Some(limit_of(5, 900)),
            models: None,
        });

        usage.update(&UsageReport {
            five_hour: Some(limit_of(40, 100)),
            seven_day: None,
            models: None,
        });

        assert_eq!(usage.five_hour, Some(limit_of(40, 100)));
        assert_eq!(usage.seven_day, Some(limit_of(5, 900)));
    }

    #[test]
    fn a_report_is_booked_on_its_account_only() {
        let mut book = UsageBook::default();
        let report = |percent| UsageReport {
            five_hour: Some(limit_of(percent, 500)),
            seven_day: None,
            models: None,
        };

        book.take(MAIN_ACCOUNT, &report(30));
        let work = book.take("work", &report(70));
        book.take(MAIN_ACCOUNT, &report(40));

        assert_eq!(work.account, "work");
        assert_eq!(work.five_hour, Some(limit_of(70, 500)));
        let known: Vec<(String, Option<Limit>)> = book
            .at(100)
            .into_iter()
            .map(|usage| (usage.account, usage.five_hour))
            .collect();
        assert_eq!(
            known,
            [
                (MAIN_ACCOUNT.to_string(), Some(limit_of(40, 500))),
                ("work".to_string(), Some(limit_of(70, 500))),
            ]
        );
    }

    #[test]
    fn an_account_whose_windows_are_all_over_is_left_out() {
        let mut book = UsageBook::default();
        book.take(
            "work",
            &UsageReport {
                five_hour: Some(limit_of(30, 100)),
                seven_day: None,
                models: None,
            },
        );

        assert_eq!(book.at(100), []);
    }

    #[test]
    fn the_book_reads_back_what_it_rendered() {
        let mut book = UsageBook::default();
        let report = UsageReport {
            five_hour: Some(limit_of(30, 500)),
            seven_day: Some(limit_of(5, 900)),
            models: None,
        };
        book.take(MAIN_ACCOUNT, &report);
        book.take("work", &report);

        let text = book.render().unwrap();

        assert_eq!(UsageBook::parse(&text), book);
    }

    #[test]
    fn the_book_still_reads_the_file_of_a_single_account() {
        let text = r#"{"account":"main","fiveHour":{"usedPercent":30,"resetsAtSeconds":500},"sevenDay":null}"#;

        let book = UsageBook::parse(text);

        assert_eq!(book.at(100).len(), 1);
        assert_eq!(book.at(100)[0].five_hour, Some(limit_of(30, 500)));
    }

    #[test]
    fn a_broken_file_is_an_empty_book() {
        assert_eq!(UsageBook::parse("not json"), UsageBook::default());
    }

    #[test]
    fn a_forgotten_account_is_gone_from_the_book() {
        let mut book = UsageBook::default();
        let report = UsageReport {
            five_hour: Some(limit_of(30, 500)),
            seven_day: None,
            models: None,
        };
        book.take(MAIN_ACCOUNT, &report);
        book.take("work", &report);

        book.forget("work");

        assert_eq!(book.at(100).len(), 1);
        assert_eq!(book.at(100)[0].account, MAIN_ACCOUNT);
    }

    #[test]
    fn the_limits_of_models_are_replaced_only_by_a_report_that_names_them() {
        let fable = |used_percent| ModelLimit {
            model: "fable".to_string(),
            limit: limit_of(used_percent, 900),
        };
        let mut usage = AccountUsage::unknown(MAIN_ACCOUNT);
        usage.update(&UsageReport {
            five_hour: None,
            seven_day: Some(limit_of(77, 900)),
            models: Some(vec![fable(100)]),
        });

        usage.update(&UsageReport {
            five_hour: Some(limit_of(40, 100)),
            seven_day: None,
            models: None,
        });
        assert_eq!(usage.models, vec![fable(100)]);
        assert_eq!(usage.at(900).models, Vec::new());

        usage.update(&UsageReport {
            five_hour: None,
            seven_day: None,
            models: Some(Vec::new()),
        });
        assert_eq!(usage.models, Vec::new());
    }

    #[test]
    fn a_limit_whose_window_is_over_is_not_known_any_more() {
        let mut usage = AccountUsage::unknown(MAIN_ACCOUNT);
        usage.update(&UsageReport {
            five_hour: Some(limit_of(30, 100)),
            seven_day: Some(limit_of(5, 900)),
            models: None,
        });

        let later = usage.at(100);

        assert_eq!(later.five_hour, None);
        assert_eq!(later.seven_day, Some(limit_of(5, 900)));
        assert!(later.is_known());
    }
}
