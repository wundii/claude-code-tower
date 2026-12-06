//! What the clocks at the user's place show, behind a trait: Claude Code writes some times
//! that way, and tests need a place that is always the same.

use chrono::{Datelike, Local, NaiveDate, TimeZone};

/// A day of the calendar.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Day {
    pub year: i32,
    /// From 1 to 12.
    pub month: u8,
    /// From 1 to 31.
    pub day: u8,
}

/// A day with a time as a clock on the wall shows it, to the minute.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WallTime {
    pub day: Day,
    /// From 0 to 23.
    pub hour: u8,
    pub minute: u8,
}

/// Translates between moments (seconds since 1970, UTC) and what the clocks at the user's
/// place show.
pub trait WallClock: Send + Sync {
    /// The day the calendar shows at this moment. `None` if the place does not say.
    fn day_at(&self, seconds: u32) -> Option<Day>;

    /// The moment the clocks show this time. If they show it twice, as in the night they are
    /// set back, it is the first of the two. `None` for a day that does not exist and for a
    /// time the clocks skip.
    fn seconds_of(&self, time: WallTime) -> Option<u32>;
}

/// The clocks of one time zone.
#[derive(Debug, Clone, Copy)]
pub struct ZoneClock<Zone>(pub Zone);

/// The clocks of the time zone the computer is set to.
pub fn local_clock() -> ZoneClock<Local> {
    ZoneClock(Local)
}

impl<Zone: TimeZone + Send + Sync> WallClock for ZoneClock<Zone> {
    fn day_at(&self, seconds: u32) -> Option<Day> {
        let moment = self.0.timestamp_opt(i64::from(seconds), 0).single()?;

        Some(Day {
            year: moment.year(),
            month: u8::try_from(moment.month()).ok()?,
            day: u8::try_from(moment.day()).ok()?,
        })
    }

    fn seconds_of(&self, time: WallTime) -> Option<u32> {
        let Day { year, month, day } = time.day;
        let shown = NaiveDate::from_ymd_opt(year, u32::from(month), u32::from(day))?.and_hms_opt(
            u32::from(time.hour),
            u32::from(time.minute),
            0,
        )?;
        let moment = self.0.from_local_datetime(&shown).earliest()?;

        u32::try_from(moment.timestamp()).ok()
    }
}

/// A place nothing is known about: no time can be translated there.
#[derive(Debug, Clone, Copy, Default)]
pub struct NoWallClock;

impl WallClock for NoWallClock {
    fn day_at(&self, _seconds: u32) -> Option<Day> {
        None
    }

    fn seconds_of(&self, _time: WallTime) -> Option<u32> {
        None
    }
}

#[cfg(test)]
mod tests {
    use chrono::FixedOffset;

    use super::*;

    /// 2026-12-06 16:00:00 UTC.
    const AFTERNOON: u32 = 1_796_572_800;

    fn ahead_by(hours: i32) -> ZoneClock<FixedOffset> {
        ZoneClock(FixedOffset::east_opt(hours * 3600).unwrap())
    }

    fn time(day: u8, hour: u8, minute: u8) -> WallTime {
        WallTime {
            day: Day {
                year: 2026,
                month: 12,
                day,
            },
            hour,
            minute,
        }
    }

    #[test]
    fn the_day_is_the_one_at_the_place_not_the_one_in_utc() {
        let day = |hours| ahead_by(hours).day_at(AFTERNOON).map(|day| day.day);

        assert_eq!(day(1), Some(6));
        assert_eq!(day(9), Some(7));
    }

    #[test]
    fn the_moment_of_a_time_is_earlier_the_further_ahead_the_place_is() {
        assert_eq!(ahead_by(0).seconds_of(time(6, 16, 0)), Some(AFTERNOON));
        assert_eq!(ahead_by(1).seconds_of(time(6, 17, 0)), Some(AFTERNOON));
        assert_eq!(
            ahead_by(1).seconds_of(time(6, 16, 30)),
            Some(AFTERNOON - 1800)
        );
    }

    #[test]
    fn a_day_that_does_not_exist_has_no_moment() {
        assert_eq!(ahead_by(1).seconds_of(time(32, 8, 0)), None);
        assert_eq!(ahead_by(1).seconds_of(time(6, 24, 0)), None);
    }

    #[test]
    fn the_local_clock_knows_the_day_of_a_moment() {
        // Whatever the zone of the machine the tests run on: it is the 6th or the 7th there.
        let day = local_clock().day_at(AFTERNOON).unwrap();

        assert_eq!((day.year, day.month), (2026, 12));
        assert!(day.day == 6 || day.day == 7);
    }

    #[test]
    fn a_place_nothing_is_known_about_translates_nothing() {
        assert_eq!(NoWallClock.day_at(AFTERNOON), None);
        assert_eq!(NoWallClock.seconds_of(time(6, 16, 0)), None);
    }
}
