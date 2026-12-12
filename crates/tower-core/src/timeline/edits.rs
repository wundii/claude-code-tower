//! What a session itself wrote to one file, edit by edit.
//!
//! Git only knows how a file differs from the last commit. Once the session's work is
//! committed, or undone again, that diff is empty, though the session did change the file.
//! Claude Code notes beside the result of every `Edit` and `Write` what it changed; that is
//! read here. As everywhere in the timeline, whatever is not known is skipped.

use std::path::Path;

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use super::time;
use crate::git_changes;
use crate::git_stash;
use crate::session_files;

/// The most edits of one file that are given: the newest ones.
const EDITS_LIMIT: usize = 50;

/// One time the session wrote to a file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FileEdit {
    /// The tool call that wrote.
    pub tool_id: String,
    /// When, in seconds since 1970 (UTC). `None` if the transcript line has no time.
    pub at_seconds: Option<u32>,
    /// What the edit changed, as a unified diff.
    pub diff: String,
    /// The diff was longer than Tower shows; its end is missing.
    pub shortened: bool,
}

/// The edits of the file in a transcript, oldest first. A path that does not start at the
/// root is taken from the folder; the file may lie outside of it.
pub fn file_edits(transcript: &str, folder: &Path, path: &str) -> Vec<FileEdit> {
    let whole = session_files::whole_path(folder, path);
    // The diff names the file as the views do: from the folder on if it lies in it.
    let shown = session_files::path_in_folder(folder, path).unwrap_or_else(|| whole.clone());

    let mut edits: Vec<FileEdit> = transcript
        .lines()
        .filter(|line| line.contains("toolUseResult"))
        .filter_map(|line| serde_json::from_str::<Value>(line).ok())
        .filter_map(|entry| edit(&entry, folder, &whole, &shown))
        .collect();

    let beyond = edits.len().saturating_sub(EDITS_LIMIT);
    edits.drain(..beyond);

    edits
}

/// The edit a transcript line tells of, if it is one of the file and did not fail.
fn edit(entry: &Value, folder: &Path, whole: &str, shown: &str) -> Option<FileEdit> {
    let result = &entry["toolUseResult"];
    let path = result["filePath"].as_str()?;
    if session_files::whole_path(folder, path) != whole {
        return None;
    }

    let block = entry["message"]["content"]
        .as_array()?
        .iter()
        .find(|block| block["type"] == "tool_result")?;
    if block["is_error"] == true {
        return None;
    }

    let shown = git_stash::shorten(diff_of(result, shown)?);

    Some(FileEdit {
        tool_id: block["tool_use_id"].as_str()?.to_string(),
        at_seconds: entry["timestamp"]
            .as_str()
            .and_then(time::seconds_since_1970),
        diff: shown.diff,
        shortened: shown.shortened,
    })
}

/// The diff of an edit: the hunks Claude Code noted, or all lines of a file it created.
fn diff_of(result: &Value, path: &str) -> Option<String> {
    let hunks = result["structuredPatch"].as_array();
    if let Some(hunks) = hunks.filter(|hunks| !hunks.is_empty()) {
        let mut diff = format!("--- a/{path}\n+++ b/{path}\n");
        for hunk in hunks {
            diff.push_str(&hunk_text(hunk)?);
        }
        return Some(diff);
    }

    if result["type"] == "create" {
        return Some(git_changes::all_added(path, result["content"].as_str()?));
    }

    None
}

fn hunk_text(hunk: &Value) -> Option<String> {
    let number = |name: &str| hunk[name].as_u64();
    let mut text = format!(
        "@@ -{},{} +{},{} @@\n",
        number("oldStart")?,
        number("oldLines")?,
        number("newStart")?,
        number("newLines")?
    );
    for line in hunk["lines"].as_array()? {
        text.push_str(line.as_str()?);
        text.push('\n');
    }

    Some(text)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    const FOLDER: &str = "/work/tower";

    /// A transcript line with the result of a tool call that wrote to a file.
    fn result(tool_id: &str, failed: bool, tool_use_result: &Value) -> String {
        json!({
            "type": "user",
            "timestamp": "2026-12-06T12:30:52.123Z",
            "message": {"content": [
                {"type": "tool_result", "tool_use_id": tool_id, "content": "ok", "is_error": failed},
            ]},
            "toolUseResult": tool_use_result,
        })
        .to_string()
    }

    fn edited(path: &str) -> Value {
        json!({
            "filePath": path,
            "structuredPatch": [
                {"oldStart": 3, "oldLines": 2, "newStart": 3, "newLines": 2,
                 "lines": [" same", "-old", "+new"]},
            ],
        })
    }

    fn edits_of(transcript: &[String]) -> Vec<FileEdit> {
        file_edits(&transcript.join("\n"), Path::new(FOLDER), "src/main.rs")
    }

    #[test]
    fn an_edit_is_given_as_a_diff_with_its_tool_call_and_time() {
        let edits = edits_of(&[result("t1", false, &edited("/work/tower/src/main.rs"))]);

        assert_eq!(
            edits,
            vec![FileEdit {
                tool_id: "t1".to_string(),
                at_seconds: Some(1_796_560_252),
                diff: "--- a/src/main.rs\n+++ b/src/main.rs\n@@ -3,2 +3,2 @@\n same\n-old\n+new\n"
                    .to_string(),
                shortened: false,
            }]
        );
    }

    #[test]
    fn a_created_file_has_all_of_its_lines_added() {
        let created = json!({
            "type": "create",
            "filePath": "/work/tower/src/main.rs",
            "content": "one\ntwo\n",
            "structuredPatch": [],
        });

        let edits = edits_of(&[result("t1", false, &created)]);

        assert_eq!(edits.len(), 1);
        assert!(edits[0].diff.ends_with("@@ -0,0 +1,2 @@\n+one\n+two\n"));
    }

    #[test]
    fn edits_of_other_files_and_failed_ones_are_left_out() {
        let edits = edits_of(&[
            result("t1", false, &edited("/work/tower/src/other.rs")),
            result("t2", true, &edited("/work/tower/src/main.rs")),
            result("t3", false, &edited("src/main.rs")),
            "no json".to_string(),
        ]);

        let tools: Vec<&str> = edits.iter().map(|edit| edit.tool_id.as_str()).collect();
        assert_eq!(tools, ["t3"]);
    }

    #[test]
    fn a_file_outside_the_folder_has_its_edits_too() {
        let transcript = result("t1", false, &edited("/tmp/notes.md"));

        let edits = file_edits(&transcript, Path::new(FOLDER), "/tmp/notes.md");

        assert_eq!(edits.len(), 1);
        assert!(edits[0].diff.starts_with("--- a//tmp/notes.md\n"));
    }

    #[test]
    fn a_result_that_tells_nothing_of_the_change_is_left_out() {
        let read = json!({"filePath": "/work/tower/src/main.rs", "type": "text"});

        assert_eq!(edits_of(&[result("t1", false, &read)]), Vec::new());
    }

    #[test]
    fn only_the_newest_edits_are_given() {
        let transcript: Vec<String> = (0..EDITS_LIMIT + 2)
            .map(|number| {
                result(
                    &format!("t{number}"),
                    false,
                    &edited("/work/tower/src/main.rs"),
                )
            })
            .collect();

        let edits = edits_of(&transcript);

        assert_eq!(edits.len(), EDITS_LIMIT);
        assert_eq!(edits[0].tool_id, "t2");
    }
}
