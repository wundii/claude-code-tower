//! The colours a theme has to provide, grouped by what they are used for. A name says what a
//! colour means, never what it looks like.
//!
//! The names are the same in the theme files and for the UI (snake case), so there is one
//! spelling of every colour.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::Color;

/// All colours of the user interface.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct ThemeColors {
    pub surface: SurfaceColors,
    pub text: TextColors,
    pub signal: SignalColors,
    pub feedback: FeedbackColors,
    pub brand: BrandColors,
    pub syntax: SyntaxColors,
    pub editor: EditorColors,
    pub diff: DiffColors,
    pub lanes: LaneColors,
}

/// Backgrounds and lines.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct SurfaceColors {
    /// The window's background.
    pub ink: Color,
    /// Header, footer and the side bar.
    pub chrome: Color,
    /// Cards and other areas that lie on the background.
    pub panel: Color,
    /// Buttons, badges and the selected entry.
    pub raised: Color,
    /// An entry under the pointer.
    pub hover: Color,
    /// Separators and quiet borders.
    pub line: Color,
    /// Borders that should be noticed.
    pub line_strong: Color,
    /// A light sheet under a drawing that was made for white paper.
    pub paper: Color,
}

/// Text, from loud to quiet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct TextColors {
    /// Headings and names.
    pub strong: Color,
    /// Running text.
    pub normal: Color,
    /// Secondary information.
    pub muted: Color,
    /// Hints and labels.
    pub faint: Color,
}

/// The state of a session. Each colour means exactly one thing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct SignalColors {
    /// The session waits for a decision and cannot go on without the user.
    pub needs_you: Color,
    /// The session has finished its turn; the user is next.
    pub your_turn: Color,
    /// The session is working.
    pub working: Color,
    /// Only background work (subagents, shells) is running.
    pub background: Color,
    /// The work is done.
    pub done: Color,
    /// The session has ended.
    pub ended: Color,
}

/// What a message to the user is about (toasts). Kept apart from the signals, which stand for
/// the states of sessions only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct FeedbackColors {
    /// Something the user should know.
    pub info: Color,
    /// Something worked.
    pub success: Color,
    /// Something failed.
    pub error: Color,
}

/// What Tower is recognised by: the colours of its wordmark, of the selection and of the
/// buttons that act. Gradients run from a colour to its `_end`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct BrandColors {
    /// The selection, the most important action, the glow around what needs attention.
    pub primary: Color,
    /// Where a gradient that starts at `primary` ends.
    pub primary_end: Color,
    /// The brightest point of the wordmark.
    pub highlight: Color,
    /// Ordinary actions such as sending, and what the user wrote.
    pub secondary: Color,
    /// Where a gradient that starts at `secondary` ends.
    pub secondary_end: Color,
}

/// The parts of source code in a code block.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct SyntaxColors {
    /// Words of the language itself, such as `if` or `return`.
    pub keyword: Color,
    /// Text in quotes.
    pub string: Color,
    /// Numbers and other fixed values such as `true`.
    pub number: Color,
    /// Comments.
    pub comment: Color,
    /// Names of functions, and of tags in markup.
    pub function: Color,
    /// Names of types and classes.
    pub r#type: Color,
    /// Names of variables, attributes and keys.
    pub variable: Color,
}

/// The view that shows a file, with its own colours for the parts of source code, so a file
/// reads like it does in an editor.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct EditorColors {
    /// Behind the code.
    pub background: Color,
    /// Behind the line numbers and the head.
    pub gutter: Color,
    /// The line numbers.
    pub line_number: Color,
    /// Code that is no special part.
    pub text: Color,
    /// Lines between the view's parts.
    pub line: Color,
    pub keyword: Color,
    pub string: Color,
    pub number: Color,
    pub comment: Color,
    pub function: Color,
    pub r#type: Color,
    pub variable: Color,
}

/// The lines of a diff. They lie behind code in the editor's colours, so they are dark enough
/// for all of those to be read on them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct DiffColors {
    /// Behind a line that came.
    pub added: Color,
    /// Behind what is new within such a line. The text on it is white.
    pub added_part: Color,
    /// Behind a line that went.
    pub removed: Color,
    /// Behind what is gone within such a line. The text on it is white.
    pub removed_part: Color,
}

/// The lanes of a Git history's graph, which take turns in these colours.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct LaneColors {
    pub one: Color,
    pub two: Color,
    pub three: Color,
    pub four: Color,
    pub five: Color,
    pub six: Color,
    pub seven: Color,
    pub eight: Color,
}
