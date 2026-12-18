//! Reads what Claude Code's command `/usage` prints into a [`UsageReport`].
//!
//! The command answers at once and without a model call (observed with Claude Code 2.1.337):
//!
//! ```text
//! Current session: 42% used · resets Dec 6, 8:09pm (Europe/Berlin)
//! Current week (all models): 7% used · resets Dec 13, 4am (Europe/Berlin)
//! ```
//!
//! The time is what the clocks at the user's place show, without seconds and mostly without
//! a year. Claude Code writes it in these shapes: `8:09pm`, `8pm` (no minutes on the full
//! hour), `Dec 6, 8:09pm` and, if the year is not the current one, `Jan 3, 2027, 4am`.

use crate::usage::{Limit, ModelLimit, UsageReport};
use crate::wall_clock::{Day, WallClock, WallTime};

/// The line of the five-hour limit begins with this.
const FIVE_HOUR_LABEL: &str = "Current session:";
/// The line of the weekly limit over all models begins with this.
const SEVEN_DAY_LABEL: &str = "Current week (all models):";
/// The line of the weekly limit of a single model begins with this, the model in brackets:
/// `Current week (Fable): 100% used · resets Dec 20, 4am (Europe/Berlin)` (seen with Claude
/// Code 2.1.349).
const MODEL_WEEK_START: &str = "Current week (";
/// Follows the used share.
const USED_MARK: &str = "% used";
/// Stands before the time the limit starts anew.
const RESETS_MARK: &str = "resets ";
/// The months as Claude Code writes them.
const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const SECONDS_PER_DAY: u32 = 24 * 60 * 60;
/// The text has no seconds, and a moment passes between Claude Code writing it and Tower
/// reading it. A reset this little in the past is still the one that was meant, not the one
/// a day or a year later.
const JUST_PASSED_SECONDS: u32 = 120;

/// Reads the answer to `/usage`. A limit whose line is missing or cannot be read is `None`
/// in the report, so it stays as it was. `None` if no limit can be read at all.
pub fn report(text: &str, now_seconds: u32, clock: &dyn WallClock) -> Option<UsageReport> {
    let limit_after = |label: &str| {
        text.lines()
            .find_map(|line| line.trim().strip_prefix(label))
            .and_then(|after_label| limit(after_label, now_seconds, clock))
    };
    let models = text
        .lines()
        .filter_map(|line| {
            let rest = line.trim().strip_prefix(MODEL_WEEK_START)?;
            let (model, after_label) = rest.split_once("):")?;
            if model == "all models" {
                return None;
            }
            Some(ModelLimit {
                model: model.trim().to_lowercase(),
                limit: limit(after_label, now_seconds, clock)?,
            })
        })
        .collect();
    let report = UsageReport {
        five_hour: limit_after(FIVE_HOUR_LABEL),
        seven_day: limit_after(SEVEN_DAY_LABEL),
        models: Some(models),
    };

    (report.five_hour.is_some() || report.seven_day.is_some()).then_some(report)
}

/// Reads what follows the label of a limit: `42% used · resets Dec 6, 8:09pm (Europe/Berlin)`.
fn limit(after_label: &str, now_seconds: u32, clock: &dyn WallClock) -> Option<Limit> {
    let (before_mark, after_mark) = after_label.split_once(USED_MARK)?;
    let used_percent = percent(before_mark)?;

    let (_, after_resets) = after_mark.split_once(RESETS_MARK)?;
    // The name of the time zone follows in brackets.
    let written = after_resets.split('(').next().unwrap_or(after_resets);
    let reset = Reset::parse(written.trim())?;

    Some(Limit {
        used_percent,
        resets_at_seconds: reset.next_moment(now_seconds, clock)?,
    })
}

/// The number at the end of the text, as a whole percent from 0 to 100. Claude Code may
/// write one decimal (`12.5`).
fn percent(text: &str) -> Option<u8> {
    let text = text.trim_end();
    let is_part_of_number = |letter: char| letter.is_ascii_digit() || letter == '.';
    let start = text
        .rfind(|letter: char| !is_part_of_number(letter))
        .map_or(0, |position| position + 1);
    let percent: f64 = text[start..].parse().ok()?;
    let percent = percent.round().clamp(0.0, 100.0);

    // The value is between 0 and 100 after the clamp.
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    Some(percent as u8)
}

/// When a limit starts anew, as far as the text says.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Reset {
    /// Month and day, if the text names them.
    date: Option<(u8, u8)>,
    year: Option<i32>,
    hour: u8,
    minute: u8,
}

impl Reset {
    /// Reads `8:09pm`, `8pm`, `Dec 6, 8:09pm` or `Jan 3, 2027, 4am`.
    fn parse(written: &str) -> Option<Self> {
        let parts: Vec<&str> = written.split(',').map(str::trim).collect();
        let (hour, minute) = time_of_day(parts.last()?)?;
        let (date, year) = match parts.as_slice() {
            [_time] => (None, None),
            [day, _time] => (Some(month_and_day(day)?), None),
            [day, year, _time] => (Some(month_and_day(day)?), Some(year.parse().ok()?)),
            _ => return None,
        };

        Some(Self {
            date,
            year,
            hour,
            minute,
        })
    }

    /// The first moment from now on at which the clocks show this. `None` if there is none,
    /// e.g. for a time the clocks skip.
    fn next_moment(&self, now_seconds: u32, clock: &dyn WallClock) -> Option<u32> {
        let earliest = now_seconds.saturating_sub(JUST_PASSED_SECONDS);

        self.candidate_days(now_seconds, clock)
            .into_iter()
            .filter_map(|day| {
                clock.seconds_of(WallTime {
                    day,
                    hour: self.hour,
                    minute: self.minute,
                })
            })
            .find(|seconds| *seconds >= earliest)
    }

    /// The days the text can mean, the earliest first: without a date today and the days
    /// after it, without a year this year and the next.
    fn candidate_days(&self, now_seconds: u32, clock: &dyn WallClock) -> Vec<Day> {
        let Some(today) = clock.day_at(now_seconds) else {
            return Vec::new();
        };
        let Some((month, day)) = self.date else {
            // Two days ahead, so that a day of 25 hours is no gap.
            return (0..=2)
                .filter_map(|days| now_seconds.checked_add(days * SECONDS_PER_DAY))
                .filter_map(|seconds| clock.day_at(seconds))
                .collect();
        };
        let in_year = |year| Day { year, month, day };

        match self.year {
            Some(year) => vec![in_year(year)],
            None => vec![in_year(today.year), in_year(today.year + 1)],
        }
    }
}

/// Reads `Dec 6` into month and day.
fn month_and_day(written: &str) -> Option<(u8, u8)> {
    let (month_name, day) = written.split_once(' ')?;
    let month = MONTHS.iter().position(|name| *name == month_name)? + 1;

    Some((u8::try_from(month).ok()?, day.trim().parse().ok()?))
}

/// Reads `8:09pm` or `8pm` into hour (0 to 23) and minute.
fn time_of_day(written: &str) -> Option<(u8, u8)> {
    let written = written.to_ascii_lowercase();
    let (clock_time, after_noon) = if let Some(time) = written.strip_suffix("pm") {
        (time, true)
    } else {
        (written.strip_suffix("am")?, false)
    };
    let (hour, minute) = match clock_time.trim().split_once(':') {
        Some((hour, minute)) => (hour, minute.parse().ok()?),
        None => (clock_time.trim(), 0),
    };
    let hour: u8 = hour.parse().ok()?;
    if !(1..=12).contains(&hour) || minute > 59 {
        return None;
    }

    // Twelve o'clock is the hour zero of its half of the day.
    let hour = hour % 12 + if after_noon { 12 } else { 0 };

    Some((hour, minute))
}

#[cfg(test)]
mod tests {
    use chrono::{DateTime, FixedOffset};

    use super::*;
    use crate::wall_clock::ZoneClock;

    /// A place whose clocks are one hour ahead of UTC all year.
    fn clock() -> ZoneClock<FixedOffset> {
        ZoneClock(FixedOffset::east_opt(3600).unwrap())
    }

    /// The seconds of a moment written like `2026-12-06T17:00:00+01:00`.
    fn seconds(moment: &str) -> u32 {
        let moment = DateTime::parse_from_rfc3339(moment).unwrap();

        u32::try_from(moment.timestamp()).unwrap()
    }

    /// The moment the tests read the text at.
    const NOW: &str = "2026-12-06T17:00:00+01:00";

    fn read(text: &str) -> Option<UsageReport> {
        report(text, seconds(NOW), &clock())
    }

    fn limit_of(used_percent: u8, resets_at: &str) -> Limit {
        Limit {
            used_percent,
            resets_at_seconds: seconds(resets_at),
        }
    }

    const ANSWER: &str = "You are currently using your subscription to power your Claude Code usage\n\
        \n\
        Current session: 42% used · resets Dec 6, 8:09pm (Europe/Berlin)\n\
        Current week (all models): 7% used · resets Dec 13, 3:59am (Europe/Berlin)\n\
        Current week (Fable): 12% used · resets Dec 13, 3:59am (Europe/Berlin)\n\
        \n\
        What's contributing to your usage?\n";

    #[test]
    fn reads_both_limits_with_their_reset() {
        let report = read(ANSWER).unwrap();

        assert_eq!(
            report.five_hour,
            Some(limit_of(42, "2026-12-06T20:09:00+01:00"))
        );
        assert_eq!(
            report.seven_day,
            Some(limit_of(7, "2026-12-13T03:59:00+01:00"))
        );
    }

    #[test]
    fn the_limit_of_a_single_model_is_not_the_weekly_limit() {
        let report = read("Current week (Fable): 12% used · resets Dec 13, 4am");

        assert_eq!(report, None);
    }

    #[test]
    fn reads_the_weekly_limits_of_single_models() {
        let report = read(
            "Current session: 35% used · 2h 44m of 5h · resets Dec 6, 8:09pm (Europe/Berlin)\n\
             Current week (all models): 77% used · day 6 of 7 · resets Dec 13, 4am (Europe/Berlin)\n\
             Current week (Fable): 100% used · resets Dec 13, 4am (Europe/Berlin)\n",
        )
        .unwrap();

        assert_eq!(report.seven_day.map(|limit| limit.used_percent), Some(77));
        assert_eq!(
            report.models,
            Some(vec![ModelLimit {
                model: "fable".to_string(),
                limit: limit_of(100, "2026-12-13T04:00:00+01:00"),
            }])
        );
    }

    #[test]
    fn reads_a_time_on_the_full_hour() {
        let report =
            read("Current week (all models): 7% used · resets Dec 13, 4am (Europe/Berlin)");

        assert_eq!(
            report.unwrap().seven_day,
            Some(limit_of(7, "2026-12-13T04:00:00+01:00"))
        );
    }

    #[test]
    fn a_time_without_a_date_is_today_if_it_is_still_to_come() {
        let report = read("Current session: 42% used · resets 8:09pm (Europe/Berlin)");

        assert_eq!(
            report.unwrap().five_hour,
            Some(limit_of(42, "2026-12-06T20:09:00+01:00"))
        );
    }

    #[test]
    fn a_time_without_a_date_is_tomorrow_if_it_is_over_today() {
        let report = read("Current session: 42% used · resets 9am");

        assert_eq!(
            report.unwrap().five_hour,
            Some(limit_of(42, "2026-12-07T09:00:00+01:00"))
        );
    }

    #[test]
    fn a_date_that_is_over_this_year_is_in_the_next_year() {
        let report = report(
            "Current week (all models): 7% used · resets Jan 3, 4am",
            seconds("2026-12-29T17:00:00+01:00"),
            &clock(),
        );

        assert_eq!(
            report.unwrap().seven_day,
            Some(limit_of(7, "2027-01-03T04:00:00+01:00"))
        );
    }

    #[test]
    fn a_year_in_the_text_is_taken_as_it_is() {
        let report = read("Current week (all models): 7% used · resets Jan 3, 2027, 4am");

        assert_eq!(
            report.unwrap().seven_day,
            Some(limit_of(7, "2027-01-03T04:00:00+01:00"))
        );
    }

    #[test]
    fn the_date_counts_at_the_users_place_not_in_utc() {
        // Half past midnight on Jan 1 at the user's place is still Dec 31 in UTC.
        let report = report(
            "Current session: 42% used · resets Jan 1, 3am",
            seconds("2027-01-01T00:30:00+01:00"),
            &clock(),
        );

        assert_eq!(
            report.unwrap().five_hour,
            Some(limit_of(42, "2027-01-01T03:00:00+01:00"))
        );
    }

    #[test]
    fn a_reset_that_has_just_passed_is_not_moved_to_the_next_day() {
        let report = report(
            "Current session: 42% used · resets 8:09pm",
            seconds("2026-12-06T20:09:30+01:00"),
            &clock(),
        );

        assert_eq!(
            report.unwrap().five_hour,
            Some(limit_of(42, "2026-12-06T20:09:00+01:00"))
        );
    }

    #[test]
    fn noon_and_midnight_are_read_as_the_twelve_hour_clock_means_them() {
        assert_eq!(time_of_day("12am"), Some((0, 0)));
        assert_eq!(time_of_day("12:30pm"), Some((12, 30)));
        assert_eq!(time_of_day("11:59PM"), Some((23, 59)));
    }

    #[test]
    fn a_share_with_a_decimal_is_rounded() {
        let report = read("Current session: 12.5% used · resets 8pm");

        assert_eq!(
            report.unwrap().five_hour.map(|limit| limit.used_percent),
            Some(13)
        );
    }

    #[test]
    fn a_line_that_cannot_be_read_leaves_its_limit_out() {
        let text = "Current session: a lot used · resets soon\n\
            Current week (all models): 7% used · resets Dec 13, 4am (Europe/Berlin)";

        let report = read(text).unwrap();

        assert_eq!(report.five_hour, None);
        assert_eq!(report.seven_day.map(|limit| limit.used_percent), Some(7));
    }

    #[test]
    fn a_line_without_a_reset_leaves_its_limit_out() {
        let text = "Current session: 0% used\n\
            Current week (all models): 7% used · resets Dec 13, 4am";

        assert_eq!(read(text).unwrap().five_hour, None);
    }

    #[test]
    fn a_time_that_does_not_exist_leaves_its_limit_out() {
        for written in ["13pm", "8:75pm", "Foo 6, 8pm", "Feb 30, 2027, 8pm", "20:09"] {
            let text = format!("Current session: 42% used · resets {written}");

            assert_eq!(read(&text), None, "{written}");
        }
    }

    #[test]
    fn a_text_in_which_nothing_can_be_found_is_no_report() {
        assert_eq!(read(""), None);
        assert_eq!(read("Unknown command: /usage"), None);
    }
}
