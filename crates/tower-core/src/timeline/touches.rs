//! Every file a session touched: the ones it read, next to the ones the timeline knows as
//! created, changed or deleted.
//!
//! Like the timeline this is read from the transcript's text alone. A tool call that failed
//! touched nothing: a `Read` of a file that is not there and an `Edit` that did not apply
//! leave no trace here. For a command line with several commands that means its deletions
//! are left out as soon as any of its commands failed.

use std::collections::HashMap;

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use super::{TimelineEvent, TimelineKind, time, timeline};

/// What a session did to a file. The order is the one the UI shows them in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FileAction {
    Read,
    Created,
    Changed,
    Deleted,
}

impl FileAction {
    /// The session wrote to the file or took it away, so its content is the session's doing.
    pub fn is_write(self) -> bool {
        self != FileAction::Read
    }
}

/// One time a session touched a file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileTouch {
    /// The path as the tool call wrote it.
    pub path: String,
    pub action: FileAction,
    /// When, in seconds since 1970 (UTC). `None` if the transcript line has no time.
    pub at_seconds: Option<u32>,
}

/// All touches of files in a transcript: first the reads, then the writes, each oldest
/// first.
pub fn file_touches(transcript: &str) -> Vec<FileTouch> {
    let mut touches = reads(transcript);
    touches.extend(timeline(transcript).iter().filter_map(write));

    touches
}

/// The change of a file as a touch. `None` for a failed one and for what is no file.
fn write(event: &TimelineEvent) -> Option<FileTouch> {
    if event.failed {
        return None;
    }
    let action = match event.kind {
        TimelineKind::FileCreated => FileAction::Created,
        TimelineKind::FileChanged => FileAction::Changed,
        TimelineKind::FileDeleted => FileAction::Deleted,
        _ => return None,
    };

    Some(FileTouch {
        path: event.subject.clone(),
        action,
        at_seconds: event.at_seconds,
    })
}

/// The files the `Read` tool was called for and did not fail on, oldest first.
fn reads(transcript: &str) -> Vec<FileTouch> {
    let mut touches: Vec<Option<FileTouch>> = Vec::new();
    let mut position_of_call: HashMap<String, usize> = HashMap::new();

    for line in transcript.lines().filter(|line| line.contains("tool_use")) {
        let Ok(entry) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        let Some(blocks) = entry["message"]["content"].as_array() else {
            continue;
        };

        for block in blocks {
            match block["type"].as_str() {
                Some("tool_use") => {
                    if let Some((tool_id, touch)) = read_call(&entry, block)
                        && !position_of_call.contains_key(tool_id)
                    {
                        position_of_call.insert(tool_id.to_string(), touches.len());
                        touches.push(Some(touch));
                    }
                }
                Some("tool_result") if block["is_error"] == true => {
                    let position = block["tool_use_id"]
                        .as_str()
                        .and_then(|tool_id| position_of_call.get(tool_id));
                    if let Some(position) = position {
                        touches[*position] = None;
                    }
                }
                _ => {}
            }
        }
    }

    touches.into_iter().flatten().collect()
}

/// The id of a call of the `Read` tool and the file it reads.
fn read_call<'block>(entry: &Value, block: &'block Value) -> Option<(&'block str, FileTouch)> {
    if block["name"].as_str() != Some("Read") {
        return None;
    }
    let tool_id = block["id"].as_str()?;
    let path = block["input"]["file_path"].as_str()?;

    let touch = FileTouch {
        path: path.to_string(),
        action: FileAction::Read,
        at_seconds: entry["timestamp"]
            .as_str()
            .and_then(time::seconds_since_1970),
    };

    Some((tool_id, touch))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    const TIME: &str = "2026-12-06T12:30:52.123Z";
    const TIME_IN_SECONDS: u32 = 1_796_560_252;

    fn call(tool_id: &str, tool: &str, input: &Value) -> String {
        json!({
            "type": "assistant",
            "timestamp": TIME,
            "message": {"content": [
                {"type": "tool_use", "id": tool_id, "name": tool, "input": input},
            ]},
        })
        .to_string()
    }

    fn result(tool_id: &str, failed: bool) -> String {
        json!({
            "type": "user",
            "message": {"content": [
                {"type": "tool_result", "tool_use_id": tool_id, "content": "x", "is_error": failed},
            ]},
        })
        .to_string()
    }

    fn touch(path: &str, action: FileAction) -> FileTouch {
        FileTouch {
            path: path.to_string(),
            action,
            at_seconds: Some(TIME_IN_SECONDS),
        }
    }

    #[test]
    fn a_read_file_is_touched_with_the_time_of_the_call() {
        let transcript = call("t1", "Read", &json!({"file_path": "/work/a.rs"}));

        let touches = file_touches(&transcript);

        assert_eq!(touches, [touch("/work/a.rs", FileAction::Read)]);
    }

    #[test]
    fn a_read_that_failed_touched_nothing() {
        let transcript = [
            call("t1", "Read", &json!({"file_path": "/work/gone.rs"})),
            result("t1", true),
            call("t2", "Read", &json!({"file_path": "/work/a.rs"})),
            result("t2", false),
        ]
        .join("\n");

        let touches = file_touches(&transcript);

        assert_eq!(touches, [touch("/work/a.rs", FileAction::Read)]);
    }

    #[test]
    fn written_and_deleted_files_follow_the_reads() {
        let transcript = [
            call(
                "t1",
                "Write",
                &json!({"file_path": "/work/new.rs", "content": "x"}),
            ),
            call("t2", "Read", &json!({"file_path": "/work/a.rs"})),
            call("t3", "Edit", &json!({"file_path": "/work/a.rs"})),
            call("t4", "Bash", &json!({"command": "rm old.txt"})),
        ]
        .join("\n");

        let touches = file_touches(&transcript);

        assert_eq!(
            touches,
            [
                touch("/work/a.rs", FileAction::Read),
                touch("/work/new.rs", FileAction::Created),
                touch("/work/a.rs", FileAction::Changed),
                touch("old.txt", FileAction::Deleted),
            ]
        );
    }

    #[test]
    fn a_write_that_failed_touched_nothing() {
        let transcript = [
            call("t1", "Edit", &json!({"file_path": "/work/a.rs"})),
            result("t1", true),
        ]
        .join("\n");

        let touches = file_touches(&transcript);

        assert_eq!(touches, []);
    }

    #[test]
    fn git_actions_are_no_files() {
        let transcript = call("t1", "Bash", &json!({"command": "git commit -m \"x\""}));

        let touches = file_touches(&transcript);

        assert_eq!(touches, []);
    }

    #[test]
    fn only_writes_count_as_writes() {
        assert!(!FileAction::Read.is_write());
        assert!(FileAction::Created.is_write());
        assert!(FileAction::Changed.is_write());
        assert!(FileAction::Deleted.is_write());
    }
}
