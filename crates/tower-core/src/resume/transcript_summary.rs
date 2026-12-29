//! What the list of resumable sessions needs from a transcript, read from its two edges.
//!
//! A transcript has one JSON object per line. The lines Tower uses:
//!
//! - `{"type":"ai-title","aiTitle":"…"}`: the title, written again whenever it changes
//! - `{"type":"last-prompt","lastPrompt":"…"}`: the user's last message
//! - `{"type":"user","message":{"content":…}}`: a message; `content` is a text or a list of
//!   blocks, of which those of type `text` count
//!
//! Everything else is skipped, and so is every line that is cut off or not JSON.

use serde_json::Value;

use crate::composer::{ImageAttachment, MessageImage, shown_with_images};

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct TranscriptSummary {
    pub title: Option<String>,
    /// The first message the user wrote themselves.
    pub first_prompt: Option<String>,
    pub last_prompt: Option<String>,
}

impl TranscriptSummary {
    /// Reads the summary from the start and the end of a transcript. The two may overlap or
    /// be the whole file. What stands later in the file wins.
    pub fn from_edges(start: &str, end: &str) -> Self {
        let mut summary = Self::default();

        for line in start.lines().chain(end.lines()) {
            let Ok(entry) = serde_json::from_str::<Value>(line) else {
                continue;
            };

            match entry["type"].as_str() {
                Some("ai-title") => keep(&mut summary.title, entry["aiTitle"].as_str()),
                Some("last-prompt") => keep(&mut summary.last_prompt, entry["lastPrompt"].as_str()),
                Some("user") if summary.first_prompt.is_none() => {
                    summary.first_prompt = own_message(&entry);
                }
                _ => {}
            }
        }

        summary
    }
}

/// The text of a transcript line, if it is a message the user wrote themselves.
pub fn own_message_of_line(line: &str) -> Option<String> {
    own_message_of(&serde_json::from_str::<Value>(line).ok()?)
}

/// The same for a line that is read already.
pub fn own_message_of(entry: &Value) -> Option<String> {
    (entry["type"] == "user")
        .then(|| own_text(entry, true))
        .flatten()
}

/// The images the user sent along with a message of the transcript, in their order.
pub fn images_of(entry: &Value) -> Vec<MessageImage> {
    let Some(blocks) = entry["message"]["content"].as_array() else {
        return Vec::new();
    };

    blocks
        .iter()
        .filter(|block| block["type"] == "image" && block["source"]["type"] == "base64")
        .filter_map(|block| {
            Some(MessageImage::of(&ImageAttachment {
                media_type: block["source"]["media_type"].as_str()?.to_string(),
                data: block["source"]["data"].as_str()?.to_string(),
            }))
        })
        .collect()
}

/// Takes the text if there is one that is not blank.
fn keep(target: &mut Option<String>, text: Option<&str>) {
    if let Some(text) = text.filter(|text| !text.trim().is_empty()) {
        *target = Some(text.to_string());
    }
}

/// The text of a `user` entry, if the user wrote it themselves: not a tool result, not a
/// message Claude Code inserted, not from a subagent.
fn own_message(entry: &Value) -> Option<String> {
    own_text(entry, false)
}

/// The text of a `user` entry the user wrote themselves. With `with_images` the images that
/// went along are shown as marks, as the conversation showed them when they were sent.
fn own_text(entry: &Value, with_images: bool) -> Option<String> {
    if entry["isMeta"] == true || entry["isSidechain"] == true || entry["isCompactSummary"] == true
    {
        return None;
    }

    let content = &entry["message"]["content"];
    let text = match content {
        Value::String(text) => text.clone(),
        Value::Array(blocks) => {
            let text = blocks
                .iter()
                .filter(|block| block["type"] == "text")
                .filter_map(|block| block["text"].as_str())
                .collect::<Vec<_>>()
                .join(" ");
            let images = blocks
                .iter()
                .filter(|block| with_images && block["type"] == "image")
                .count();
            shown_with_images(&text, images)
        }
        _ => return None,
    };

    // Claude Code wraps what it inserts in tags, e.g. `<command-name>`.
    let text = text.trim();
    if let Some(typed) = skill_message(text) {
        return Some(typed);
    }
    (!text.is_empty() && !text.starts_with('<')).then(|| text.to_string())
}

/// What the user typed to run a skill, `/release 0.8.0`. Claude Code writes it down in tags,
/// the message first. Its own commands like `/clear` start with the name instead; they are
/// no part of the conversation.
fn skill_message(text: &str) -> Option<String> {
    if !text.starts_with("<command-message>") {
        return None;
    }
    let inside = |tag: &str| {
        let (_, after) = text.split_once(&format!("<{tag}>"))?;
        let (inside, _) = after.rsplit_once(&format!("</{tag}>"))?;
        Some(inside.trim())
    };
    let name = inside("command-name")?;
    let given = inside("command-args").unwrap_or_default();

    Some(format!("{name} {given}").trim_end().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn summary(text: &str) -> TranscriptSummary {
        TranscriptSummary::from_edges(text, "")
    }

    #[test]
    fn the_summary_of_a_compacted_conversation_is_no_message_of_the_user() {
        let line = r#"{"type":"user","isCompactSummary":true,"message":{"content":"This session is being continued"}}"#;

        assert_eq!(own_message_of_line(line), None);
    }

    #[test]
    fn a_message_with_images_shows_a_mark_for_each() {
        let with_text = r#"{"type":"user","message":{"content":[{"type":"text","text":"Which colour?"},{"type":"image","source":{"type":"base64","media_type":"image/png","data":"QUJD"}}]}}"#;
        let alone = r#"{"type":"user","message":{"content":[{"type":"image","source":{}},{"type":"image","source":{}}]}}"#;

        assert_eq!(
            own_message_of_line(with_text).as_deref(),
            Some("Which colour?\n[Image #1]")
        );
        assert_eq!(
            own_message_of_line(alone).as_deref(),
            Some("[Image #1] [Image #2]")
        );
    }

    #[test]
    fn reads_title_and_last_prompt() {
        let read = summary(
            r#"{"type":"ai-title","aiTitle":"Fix the bug"}
{"type":"last-prompt","lastPrompt":"go on"}"#,
        );

        assert_eq!(read.title.as_deref(), Some("Fix the bug"));
        assert_eq!(read.last_prompt.as_deref(), Some("go on"));
    }

    #[test]
    fn the_later_title_wins_also_across_the_edges() {
        let start = r#"{"type":"ai-title","aiTitle":"First"}"#;
        let end = r#"{"type":"ai-title","aiTitle":"Second"}
{"type":"ai-title","aiTitle":"Third"}"#;

        assert_eq!(
            TranscriptSummary::from_edges(start, end).title.as_deref(),
            Some("Third")
        );
    }

    #[test]
    fn the_first_own_message_is_the_first_prompt() {
        let read = summary(
            r#"{"type":"user","isMeta":true,"message":{"content":"inserted"}}
{"type":"user","message":{"content":"<command-name>/clear</command-name>"}}
{"type":"user","isSidechain":true,"message":{"content":"from a subagent"}}
{"type":"user","message":{"content":[{"type":"tool_result","content":"x"}]}}
{"type":"user","message":{"content":"  my question  "}}
{"type":"user","message":{"content":"my second question"}}"#,
        );

        assert_eq!(read.first_prompt.as_deref(), Some("my question"));
    }

    #[test]
    fn a_skill_the_user_ran_is_shown_as_it_was_typed() {
        let said = |text: &str| {
            let line = serde_json::json!({"type": "user", "message": {"content": text}});
            own_message_of_line(&line.to_string())
        };

        assert_eq!(
            said(
                "<command-message>release</command-message>\n<command-name>/release</command-name>"
            )
            .as_deref(),
            Some("/release")
        );
        assert_eq!(
            said("<command-message>p:plan</command-message>\n<command-name>/p:plan</command-name>\n<command-args>eins\nzwei <b></command-args>\n")
                .as_deref(),
            Some("/p:plan eins\nzwei <b>")
        );
        assert_eq!(
            said("<command-name>/model</command-name>\n<command-message>model</command-message>"),
            None
        );
    }

    #[test]
    fn reads_a_message_made_of_blocks() {
        let read = summary(
            r#"{"type":"user","message":{"content":[{"type":"text","text":"look at"},{"type":"image"},{"type":"text","text":"this"}]}}"#,
        );

        assert_eq!(read.first_prompt.as_deref(), Some("look at this"));
    }

    #[test]
    fn skips_cut_off_lines_unknown_entries_and_blank_texts() {
        let read = summary(
            r#"itle","aiTitle":"cut off at the start"}
{"type":"something-new","aiTitle":"not a title"}
{"type":"ai-title","aiTitle":"   "}
{"type":"ai-title"}
[1, 2, 3]
{"type":"ai-title","aiTitle":"Real"}
{"type":"last-prompt","lastPrompt":"cut off at the en"#,
        );

        assert_eq!(read.title.as_deref(), Some("Real"));
        assert_eq!(read.last_prompt, None);
    }

    #[test]
    fn an_empty_transcript_has_nothing() {
        assert_eq!(summary(""), TranscriptSummary::default());
    }
}
