//! Recorded speech as samples: how loud it is, whether there is anything in it, and how it
//! goes to a speech model.

/// What the speech models take: one channel with this many samples a second.
pub const SAMPLE_RATE: u32 = 16_000;

/// The samples of a tenth of a second. Loudness is told for pieces of this length: a word is
/// longer, a click is not much shorter.
const WINDOW: usize = 1_600;

/// Nothing spoken is quieter than this in its loudest moment, in decibels below full scale.
/// Quiet speech into a headset reaches about -38, a silent room stays below -60.
const QUIETEST_SPEECH: f64 = -55.0;

/// How many tenths of a second must be louder than [`QUIETEST_SPEECH`] before the user has
/// spoken: a click, a breath or a crackle alone is shorter (spec 0022, T6).
const SHORTEST_SPEECH: usize = 3;

/// Where the level shown to the user begins and where it is full, in the same decibels.
const LEVEL_FROM: f64 = -60.0;
const LEVEL_FULL: f64 = -25.0;

/// What a recording holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Content {
    /// The microphone gave nothing at all: no samples, or only zeros.
    NoSignal,
    /// There is sound, but nobody spoke.
    Silence,
    Speech,
}

/// What the samples hold. A speech model makes up sentences from silence, so silence must
/// be told apart before.
pub fn content(samples: &[i16]) -> Content {
    if samples.iter().all(|sample| *sample == 0) {
        return Content::NoSignal;
    }

    let spoken = samples
        .chunks(WINDOW)
        .filter(|window| decibels(window) >= QUIETEST_SPEECH)
        .count()
        >= SHORTEST_SPEECH;

    if spoken {
        Content::Speech
    } else {
        Content::Silence
    }
}

/// How loud the samples are, from 0 (nothing to hear) to 1.
pub fn level(samples: &[i16]) -> f64 {
    ((decibels(samples) - LEVEL_FROM) / (LEVEL_FULL - LEVEL_FROM)).clamp(0.0, 1.0)
}

/// The loudness in decibels below full scale; minus infinity for complete silence.
fn decibels(samples: &[i16]) -> f64 {
    let mut count = 0.0;
    let mut squares = 0.0;
    for sample in samples {
        let part = f64::from(*sample) / f64::from(i16::MAX);
        squares += part * part;
        count += 1.0;
    }

    if count == 0.0 {
        return f64::NEG_INFINITY;
    }
    10.0 * (squares / count).log10()
}

/// The samples as a WAV file.
pub fn wav(samples: &[i16]) -> Vec<u8> {
    const HEADER_BEHIND_SIZE: u32 = 36;
    const BYTES_PER_SAMPLE: u16 = 2;

    // A recording ends long before its size outgrows the header (spec 0022, A6).
    let size = u32::try_from(samples.len() * 2).unwrap_or(u32::MAX - HEADER_BEHIND_SIZE);

    let mut file = Vec::with_capacity(samples.len() * 2 + 44);
    file.extend_from_slice(b"RIFF");
    file.extend_from_slice(&(size + HEADER_BEHIND_SIZE).to_le_bytes());
    file.extend_from_slice(b"WAVEfmt ");
    file.extend_from_slice(&16_u32.to_le_bytes());
    // Plain samples, one channel
    file.extend_from_slice(&1_u16.to_le_bytes());
    file.extend_from_slice(&1_u16.to_le_bytes());
    file.extend_from_slice(&SAMPLE_RATE.to_le_bytes());
    file.extend_from_slice(&(SAMPLE_RATE * u32::from(BYTES_PER_SAMPLE)).to_le_bytes());
    file.extend_from_slice(&BYTES_PER_SAMPLE.to_le_bytes());
    file.extend_from_slice(&(BYTES_PER_SAMPLE * 8).to_le_bytes());
    file.extend_from_slice(b"data");
    file.extend_from_slice(&size.to_le_bytes());
    for sample in samples {
        file.extend_from_slice(&sample.to_le_bytes());
    }
    file
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A tone that swings between the two heights.
    fn tone(height: i16, samples: usize) -> Vec<i16> {
        [height, -height]
            .into_iter()
            .cycle()
            .take(samples)
            .collect()
    }

    #[test]
    fn a_microphone_that_gives_only_zeros_gives_no_signal() {
        assert_eq!(content(&[]), Content::NoSignal);
        assert_eq!(content(&[0; 5_000]), Content::NoSignal);
    }

    #[test]
    fn the_noise_of_a_quiet_room_is_silence() {
        assert_eq!(content(&tone(20, 16_000)), Content::Silence);
    }

    #[test]
    fn one_quiet_word_in_a_long_silence_is_speech() {
        let mut samples = tone(20, 160_000);
        samples.extend(tone(400, WINDOW * 3));
        samples.extend(tone(20, 160_000));

        assert_eq!(content(&samples), Content::Speech);
    }

    #[test]
    fn a_click_in_a_long_silence_is_silence() {
        let mut samples = tone(20, 160_000);
        samples.extend(tone(4_000, WINDOW * 2));
        samples.extend(tone(20, 160_000));

        assert_eq!(content(&samples), Content::Silence);
    }

    #[test]
    fn short_sounds_apart_from_each_other_add_up_to_speech() {
        let mut samples = Vec::new();
        for _ in 0..3 {
            samples.extend(tone(20, WINDOW * 5));
            samples.extend(tone(400, WINDOW));
        }

        assert_eq!(content(&samples), Content::Speech);
    }

    #[test]
    fn the_level_follows_the_loudness_and_stays_within_its_range() {
        assert!(level(&[]).abs() < f64::EPSILON);
        assert!(level(&[0; 100]).abs() < f64::EPSILON);
        assert!(level(&tone(400, 100)) < level(&tone(1_000, 100)));
        assert!((level(&tone(i16::MAX, 100)) - 1.0).abs() < f64::EPSILON);
    }

    #[test]
    fn a_wav_file_says_what_it_holds() {
        let file = wav(&[1, -2]);

        assert_eq!(&file[0..4], b"RIFF");
        assert_eq!(&file[4..8], &40_u32.to_le_bytes());
        assert_eq!(&file[24..28], &16_000_u32.to_le_bytes());
        assert_eq!(&file[40..44], &4_u32.to_le_bytes());
        assert_eq!(&file[44..], &[1, 0, 254, 255]);
    }
}
