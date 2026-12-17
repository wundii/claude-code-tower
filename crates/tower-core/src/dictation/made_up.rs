//! Texts a speech model makes up from noise without speech. Whisper learned from subtitled
//! videos, and their subtitles end with thanks or the name of whoever wrote them: that is what
//! it hears in a breath or a click (spec 0022, T7).

/// The phrases, written without punctuation and in small letters. A text that is one of them
/// and nothing else counts as nothing understood.
const PHRASES: &[&str] = &[
    "vielen dank",
    "danke",
    "danke schön",
    "dankeschön",
    "danke fürs zuschauen",
    "vielen dank fürs zuschauen",
    "thank you",
    "thanks",
    "thank you very much",
    "thanks for watching",
    "thank you for watching",
];

/// Subtitles name who made them; what follows differs from video to video.
const PREFIXES: &[&str] = &[
    "untertitel im auftrag des",
    "untertitel der amara org community",
];

/// Whether the text is only a phrase the model makes up from noise.
pub fn is_made_up(text: &str) -> bool {
    let plain = plain(text);
    PHRASES.contains(&plain.as_str()) || PREFIXES.iter().any(|prefix| plain.starts_with(prefix))
}

/// The words of the text in small letters, punctuation as space, one space between them.
fn plain(text: &str) -> String {
    text.to_lowercase()
        .chars()
        .map(|char| if char.is_alphanumeric() { char } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_thanks_of_a_subtitle_is_made_up() {
        assert!(is_made_up("Vielen Dank."));
        assert!(is_made_up(" vielen Dank! "));
        assert!(is_made_up("Danke fürs Zuschauen!"));
        assert!(is_made_up("Thank you."));
        assert!(is_made_up("Thanks for watching!"));
    }

    #[test]
    fn whoever_made_the_subtitles_is_made_up() {
        assert!(is_made_up("Untertitel im Auftrag des ZDF, 2020"));
        assert!(is_made_up("Untertitel im Auftrag des ZDF für funk, 2017"));
        assert!(is_made_up("Untertitel der Amara.org-Community"));
    }

    #[test]
    fn thanks_within_more_text_stays() {
        assert!(!is_made_up("Vielen Dank, das passt so."));
        assert!(!is_made_up("Mach weiter, vielen Dank."));
        assert!(!is_made_up("Thank you, go on."));
    }

    #[test]
    fn other_short_answers_stay() {
        assert!(!is_made_up("Ja."));
        assert!(!is_made_up("Mach weiter."));
        assert!(!is_made_up(""));
    }
}
