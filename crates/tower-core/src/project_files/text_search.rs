//! The search for a text in the files of a project (spec 0028, SI1 to SI7).

use std::ops::{ControlFlow, Range};
use std::path::Path;

use serde::Serialize;
use specta::Type;

use super::marks::{self, TextPart, Words, parts};
use super::{Project, SearchTurn};
use crate::file_view::{self, TEXT_LIMIT};
use crate::pdf;

/// A text shorter than this is not searched for: it would be found nearly everywhere.
const SHORTEST_TEXT: usize = 2;
/// How many lines are given at most, of all files and of one.
pub const MOST_LINES: usize = 500;
pub const MOST_LINES_PER_FILE: usize = 50;
/// How many characters of a long line are given, and how many of them before the first place.
const EXCERPT: usize = 240;
const EXCERPT_BEFORE: usize = 60;
/// So much of a file is looked at first: what is no text mostly shows it there.
const FIRST_BYTES: u64 = 8 * 1024;
/// A character takes at most four bytes.
const BYTES_READ: u64 = 4 * TEXT_LIMIT as u64;

/// What a search in the files found, in the order of the tree.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundLines {
    pub lines: Vec<FoundLine>,
    /// In how many files these lines are.
    pub files: u32,
    /// There are more lines than are given, in all or in one of the files.
    pub more: bool,
    /// The text was too short to search for it.
    pub too_short: bool,
}

/// A line that holds the text, once or more.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundLine {
    /// The file, from the project folder on.
    pub path: String,
    /// Counted from 1.
    pub line: u32,
    /// The line without the space before it. Of a long one what stands around the first place.
    pub text: Vec<TextPart>,
}

/// The lines that hold the text as it is written, whatever its case. `None` if the search
/// was ended.
pub fn find_text(project: &Project, text: &str, turn: &SearchTurn) -> Option<FoundLines> {
    if text.trim().chars().count() < SHORTEST_TEXT {
        return Some(FoundLines {
            too_short: true,
            ..FoundLines::default()
        });
    }

    let words = Words::whole(text);
    let mut found = FoundLines::default();
    // The walk also ends when there is no more room; then what was found counts.
    let _ = project.walk(&mut |path, _| {
        if turn.is_over() {
            return ControlFlow::Break(());
        }
        let Some(content) = text_of(project, path) else {
            return ControlFlow::Continue(());
        };

        let room = MOST_LINES - found.lines.len();
        let mut lines = lines_with(path, &content, &words, MOST_LINES_PER_FILE.min(room) + 1);
        if lines.is_empty() {
            return ControlFlow::Continue(());
        }
        if room == 0 {
            found.more = true;
            return ControlFlow::Break(());
        }
        if lines.len() > MOST_LINES_PER_FILE.min(room) {
            found.more = true;
            lines.pop();
        }
        found.files += 1;
        found.lines.append(&mut lines);

        ControlFlow::Continue(())
    });
    if turn.is_over() {
        return None;
    }

    Some(found)
}

/// The text of a file, as much of it as the viewer shows. `None` if it is none or cannot be
/// read.
fn text_of(project: &Project, path: &str) -> Option<String> {
    let whole = project.folder.join(path);
    if file_view::is_picture(Path::new(path)) || pdf::is_pdf(&whole) {
        return None;
    }

    let read = |most: u64| {
        let bytes = project.file_system.read_start_bytes(&whole, most).ok()?;
        (!bytes.contains(&0)).then_some(bytes)
    };
    let mut bytes = read(FIRST_BYTES)?;
    if u64::try_from(bytes.len()).is_ok_and(|length| length == FIRST_BYTES) {
        bytes = read(BYTES_READ)?;
    }
    if let Err(error) = std::str::from_utf8(&bytes) {
        // Only a character that was cut at the end of what was read is no reason to stop.
        if error.error_len().is_some() {
            return None;
        }
        bytes.truncate(error.valid_up_to());
    }

    let mut text = String::from_utf8(bytes).ok()?;
    if let Some((end, _)) = text.char_indices().nth(TEXT_LIMIT) {
        text.truncate(end);
    }

    Some(text)
}

fn lines_with(path: &str, content: &str, words: &Words, most: usize) -> Vec<FoundLine> {
    // Most files hold nothing: they are not cut into lines.
    if !words.all_in(&marks::lower(content)) {
        return Vec::new();
    }

    content
        .lines()
        .enumerate()
        .filter(|(_, line)| words.all_in(&marks::lower(line)))
        .take(most)
        .map(|(index, line)| FoundLine {
            path: path.to_string(),
            line: u32::try_from(index + 1).unwrap_or(u32::MAX),
            text: excerpt(line.trim(), words),
        })
        .collect()
}

/// The line with the found places, cut around the first one if it is long.
fn excerpt(line: &str, words: &Words) -> Vec<TextPart> {
    let places = words.places_in(line);
    let shown = around(line, places.first().map_or(0, |place| place.start));

    let cut = |there: bool| {
        there.then(|| TextPart {
            text: "…".to_string(),
            found: false,
        })
    };
    cut(shown.start > 0)
        .into_iter()
        .chain(parts(line, shown.clone(), &places))
        .chain(cut(shown.end < line.len()))
        .collect()
}

/// What is shown of a line whose first place begins at `first`.
fn around(line: &str, first: usize) -> Range<usize> {
    if line.chars().count() <= EXCERPT {
        return 0..line.len();
    }

    let start = line[..first]
        .char_indices()
        .rev()
        .nth(EXCERPT_BEFORE - 1)
        .map_or(0, |(at, _)| at);
    let end = line[start..]
        .char_indices()
        .nth(EXCERPT)
        .map_or(line.len(), |(at, _)| start + at);

    start..end
}
