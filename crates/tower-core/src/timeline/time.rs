//! Reads the time of a transcript entry. Done by hand, as the core has no date library and
//! needs nothing else of one.

const SECONDS_PER_MINUTE: i64 = 60;
const SECONDS_PER_HOUR: i64 = 3_600;
const SECONDS_PER_DAY: i64 = 86_400;

/// The seconds since 1970 of a time like `2026-12-06T12:30:52.123Z`. Parts of a second are
/// dropped. `None` for anything else, also for a time that is not given in UTC (`Z`).
pub(crate) fn seconds_since_1970(timestamp: &str) -> Option<u32> {
    let (date, time) = timestamp.strip_suffix('Z')?.split_once('T')?;
    let [year, month, day] = numbers(date, '-')?;
    let whole_seconds = time.split('.').next()?;
    let [hour, minute, second] = numbers(whole_seconds, ':')?;

    // 60 is a leap second.
    let is_valid = (1..=12).contains(&month)
        && (1..=31).contains(&day)
        && (0..24).contains(&hour)
        && (0..60).contains(&minute)
        && (0..=60).contains(&second);
    if !is_valid {
        return None;
    }

    let seconds = days_since_1970(year, month, day) * SECONDS_PER_DAY
        + hour * SECONDS_PER_HOUR
        + minute * SECONDS_PER_MINUTE
        + second;
    u32::try_from(seconds).ok()
}

/// The milliseconds since 1970 of a time like `2026-12-06T12:30:52.123Z`, with the parts of
/// a second it gives. `None` like [`seconds_since_1970`].
pub(crate) fn millis_since_1970(timestamp: &str) -> Option<u64> {
    let seconds = u64::from(seconds_since_1970(timestamp)?);
    let fraction = timestamp
        .strip_suffix('Z')?
        .split_once('.')
        .map_or("", |(_, fraction)| fraction);
    if !fraction.chars().all(|digit| digit.is_ascii_digit()) {
        return None;
    }
    // Only the first three digits are milliseconds; fewer are filled up with zeros.
    let millis: String = fraction.chars().chain("000".chars()).take(3).collect();

    Some(seconds * 1000 + millis.parse::<u64>().ok()?)
}

/// Exactly three whole numbers without sign, such as the parts of `12:30:52`.
fn numbers(text: &str, separator: char) -> Option<[i64; 3]> {
    let mut parts = text.split(separator).map(|part| {
        let only_digits = !part.is_empty() && part.chars().all(|digit| digit.is_ascii_digit());
        only_digits.then(|| part.parse::<i64>().ok()).flatten()
    });

    let found = [parts.next()??, parts.next()??, parts.next()??];
    parts.next().is_none().then_some(found)
}

/// The days from 1970-01-01 to a date of the Gregorian calendar.
///
/// Counts in years that start in March, so that the leap day is the last day of a year, and
/// in eras of 400 years, which all have the same number of days.
fn days_since_1970(year: i64, month: i64, day: i64) -> i64 {
    const DAYS_PER_ERA: i64 = 146_097;
    const DAYS_FROM_YEAR_ZERO_TO_1970: i64 = 719_468;

    let march_based_year = if month <= 2 { year - 1 } else { year };
    let era = march_based_year.div_euclid(400);
    let year_of_era = march_based_year.rem_euclid(400);
    let months_since_march = (month + 9) % 12;
    let day_of_year = (153 * months_since_march + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;

    era * DAYS_PER_ERA + day_of_era - DAYS_FROM_YEAR_ZERO_TO_1970
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_milliseconds_of_a_time() {
        let whole = millis_since_1970("2026-12-06T12:30:52Z").unwrap();

        assert_eq!(
            millis_since_1970("2026-12-06T12:30:52.123Z"),
            Some(whole + 123)
        );
        assert_eq!(
            millis_since_1970("2026-12-06T12:30:52.5Z"),
            Some(whole + 500)
        );
        assert_eq!(
            millis_since_1970("2026-12-06T12:30:52.1234Z"),
            Some(whole + 123)
        );
        assert_eq!(millis_since_1970("2026-12-06T12:30:52.x1Z"), None);
    }

    #[test]
    fn reads_a_time_as_seconds_since_1970() {
        let seconds = seconds_since_1970("2026-12-06T12:30:52.123Z");

        assert_eq!(seconds, Some(1_796_560_252));
    }

    #[test]
    fn starts_counting_in_1970() {
        let seconds = seconds_since_1970("1970-01-01T00:00:00Z");

        assert_eq!(seconds, Some(0));
    }

    #[test]
    fn counts_the_leap_day() {
        let before = seconds_since_1970("2024-02-28T00:00:00.000Z");
        let after = seconds_since_1970("2024-03-01T00:00:00.000Z");

        assert_eq!(before, Some(1_709_078_400));
        assert_eq!(after, Some(1_709_251_200));
    }

    #[test]
    fn does_not_read_what_is_not_a_time() {
        assert_eq!(seconds_since_1970(""), None);
        assert_eq!(seconds_since_1970("yesterday"), None);
        assert_eq!(seconds_since_1970("2026-12-06"), None);
        assert_eq!(seconds_since_1970("2026-13-06T12:30:52Z"), None);
        assert_eq!(seconds_since_1970("2026-12-06T25:30:52Z"), None);
        assert_eq!(seconds_since_1970("2026-12-06T12:30Z"), None);
        assert_eq!(seconds_since_1970("2026-12-06T12:30:+2Z"), None);
    }

    #[test]
    fn does_not_guess_the_time_of_another_time_zone() {
        let seconds = seconds_since_1970("2026-12-06T12:30:52+01:00");

        assert_eq!(seconds, None);
    }

    #[test]
    fn does_not_read_a_time_outside_of_what_the_number_holds() {
        assert_eq!(seconds_since_1970("1969-12-31T23:59:59Z"), None);
        assert_eq!(seconds_since_1970("2200-01-01T00:00:00Z"), None);
    }
}
