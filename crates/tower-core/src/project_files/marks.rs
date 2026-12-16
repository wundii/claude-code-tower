//! Finds words in a text whatever their case, and cuts the text into what was found and what
//! stands around it, so the UI can mark the places without searching again.

use std::ops::Range;

use serde::Serialize;
use specta::Type;

/// A piece of a text: found, or standing around what was found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TextPart {
    pub text: String,
    pub found: bool,
}

/// What is searched for, in lower case.
pub(crate) struct Words(Vec<String>);

impl Words {
    /// The words of a text, parted by spaces.
    pub(crate) fn of(text: &str) -> Self {
        Self(text.split_whitespace().map(lower).collect())
    }

    /// The whole text as one, with the spaces in it.
    pub(crate) fn whole(text: &str) -> Self {
        Self(vec![lower(text.trim())])
    }

    /// Whether every word stands in a text that is in lower case already.
    pub(crate) fn all_in(&self, lower_text: &str) -> bool {
        self.0.iter().all(|word| lower_text.contains(word.as_str()))
    }

    /// Whether a text that is in lower case already begins with one of the words.
    pub(crate) fn one_begins(&self, lower_text: &str) -> bool {
        self.0
            .iter()
            .any(|word| lower_text.starts_with(word.as_str()))
    }

    /// Where the words stand in the text, in order and without overlaps.
    pub(crate) fn places_in(&self, text: &str) -> Vec<Range<usize>> {
        let folded = Folded::of(text);
        let mut places: Vec<Range<usize>> = self
            .0
            .iter()
            .filter(|word| !word.is_empty())
            .flat_map(|word| folded.places_of(word))
            .collect();
        places.sort_by_key(|place| place.start);

        let mut apart: Vec<Range<usize>> = Vec::new();
        for place in places {
            match apart.last_mut() {
                Some(last) if place.start <= last.end => last.end = last.end.max(place.end),
                _ => apart.push(place),
            }
        }

        apart
    }
}

/// The text in lower case, letter by letter, so it does not depend on what stands around one.
pub(crate) fn lower(text: &str) -> String {
    if text.is_ascii() {
        return text.to_ascii_lowercase();
    }

    text.chars().flat_map(char::to_lowercase).collect()
}

/// A text in lower case that knows where each byte of it came from: a few letters have
/// another length in lower case.
struct Folded {
    text: String,
    /// For each byte in lower case the range of its letter in the text as it was.
    origins: Vec<Range<usize>>,
}

impl Folded {
    fn of(text: &str) -> Self {
        let mut folded = Self {
            text: String::with_capacity(text.len()),
            origins: Vec::with_capacity(text.len()),
        };
        for (at, letter) in text.char_indices() {
            folded.text.extend(letter.to_lowercase());
            folded
                .origins
                .resize(folded.text.len(), at..at + letter.len_utf8());
        }

        folded
    }

    fn places_of(&self, word: &str) -> Vec<Range<usize>> {
        self.text
            .match_indices(word)
            .map(|(at, _)| self.origins[at].start..self.origins[at + word.len() - 1].end)
            .collect()
    }
}

/// A part of a text, cut at the places that were found in the whole text.
pub(crate) fn parts(text: &str, shown: Range<usize>, places: &[Range<usize>]) -> Vec<TextPart> {
    let mut parts = Vec::new();
    let mut push = |from: usize, to: usize, found: bool| {
        if from < to {
            parts.push(TextPart {
                text: text[from..to].to_string(),
                found,
            });
        }
    };

    let mut at = shown.start;
    for place in places {
        let start = place.start.clamp(at, shown.end);
        let end = place.end.clamp(start, shown.end);
        push(at, start, false);
        push(start, end, true);
        at = end;
    }
    push(at, shown.end, false);

    parts
}

#[cfg(test)]
mod tests {
    use super::*;

    fn marked(text: &str, words: &Words) -> String {
        parts(text, 0..text.len(), &words.places_in(text))
            .into_iter()
            .map(|part| {
                if part.found {
                    format!("[{}]", part.text)
                } else {
                    part.text
                }
            })
            .collect()
    }

    #[test]
    fn marks_every_place_whatever_the_case() {
        assert_eq!(
            marked("Über und über ÜBER", &Words::whole("über")),
            "[Über] und [über] [ÜBER]"
        );
    }

    #[test]
    fn words_that_overlap_are_one_place() {
        assert_eq!(
            marked("GitLog.svelte", &Words::of("gitl tlog")),
            "[GitLog].svelte"
        );
    }

    #[test]
    fn letters_that_grow_in_lower_case_do_not_shift_the_places() {
        assert_eq!(marked("İİ log", &Words::whole("LOG")), "İİ [log]");
        assert_eq!(marked("İx", &Words::whole("i")), "[İ]x");
    }

    #[test]
    fn a_place_across_the_edge_of_the_shown_part_is_cut() {
        let text = "lib/git.rs";
        let places = Words::whole("lib/git").places_in(text);

        let name = parts(text, 4..text.len(), &places);

        assert_eq!(
            name,
            vec![
                TextPart {
                    text: "git".to_string(),
                    found: true
                },
                TextPart {
                    text: ".rs".to_string(),
                    found: false
                },
            ]
        );
    }
}
