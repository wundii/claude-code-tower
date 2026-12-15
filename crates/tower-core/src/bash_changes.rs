//! The files that changed while a Bash command ran (spec 0003, BD1 to BD9). Claude Code
//! finds them in a Git repository and hands them over with the result of the command
//! (`bashEditDiff`), in its stream as in its transcripts.

use std::collections::HashSet;
use std::fmt::Write;
use std::path::Path;

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use crate::file_view::language;

/// How many files are named. Those beyond are only counted.
const MOST_FILES: usize = 20;

/// What changed while one Bash command ran.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BashChanges {
    pub files: Vec<ChangedFile>,
    /// How many more files changed than are named.
    pub more: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    /// The whole path.
    pub path: String,
    pub change: FileChange,
    /// Its language, in the names code blocks use. Empty if it is not known.
    pub language: String,
    /// The sections of the diff as Git writes them. `None` if Claude Code gives none, e.g.
    /// for a binary or a very large file.
    pub diff: Option<String>,
    pub added: u32,
    pub removed: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FileChange {
    Created,
    Edited,
    Deleted,
}

/// Reads what Claude Code says about the result of a Bash command. `None` if it names no
/// changed file.
pub fn of_result(tool_use_result: &Value) -> Option<BashChanges> {
    let said = &tool_use_result["bashEditDiff"];
    let created = paths(&said["createdFiles"]);
    let deleted = paths(&said["deletedFiles"]);

    // A file is named once, whatever Claude Code says: the UI tells them apart by their path.
    let mut known = HashSet::new();
    let mut files: Vec<ChangedFile> = said["files"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(with_diff)
        .filter(|file| known.insert(file.path.clone()))
        .collect();
    let drawn = files.len();

    // The rest is named without a diff.
    let named = said["changedFiles"].as_array().into_iter().flatten();
    files.extend(
        named
            .filter_map(Value::as_str)
            .filter(|path| known.insert((*path).to_string()))
            .map(|path| ChangedFile {
                path: path.to_string(),
                change: change(created.contains(path), deleted.contains(path)),
                language: String::new(),
                diff: None,
                added: 0,
                removed: 0,
            }),
    );

    // Claude Code counts those without a diff, and may count more than it names.
    let without_diff = said["moreFiles"]
        .as_u64()
        .and_then(|count| usize::try_from(count).ok())
        .unwrap_or_default();
    let all = files.len().max(drawn + without_diff);
    files.truncate(MOST_FILES);
    if files.is_empty() && all == 0 {
        return None;
    }

    Some(BashChanges {
        more: count(all - files.len()),
        files,
    })
}

/// Every file the command changed, each once and however many there are, with what happened
/// to it.
pub fn every_file(tool_use_result: &Value) -> Vec<(&str, FileChange)> {
    let said = &tool_use_result["bashEditDiff"];
    let created = paths(&said["createdFiles"]);
    let deleted = paths(&said["deletedFiles"]);

    let with_diff = said["files"].as_array().into_iter().flatten();
    let with_diff =
        with_diff.filter_map(|file| Some((file["filePath"].as_str()?, change_of(file))));
    let named = said["changedFiles"].as_array().into_iter().flatten();
    let named = named
        .filter_map(Value::as_str)
        .map(|path| (path, change(created.contains(path), deleted.contains(path))));

    let mut known = HashSet::new();
    with_diff
        .chain(named)
        .filter(|(path, _)| known.insert(*path))
        .collect()
}

fn change_of(file: &Value) -> FileChange {
    change(file["created"] == true, file["deleted"] == true)
}

fn change(created: bool, deleted: bool) -> FileChange {
    if created {
        FileChange::Created
    } else if deleted {
        FileChange::Deleted
    } else {
        FileChange::Edited
    }
}

fn paths(named: &Value) -> HashSet<&str> {
    named
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect()
}

/// A file with its sections, written the way Git writes a diff.
fn with_diff(file: &Value) -> Option<ChangedFile> {
    let path = file["filePath"].as_str()?.to_string();
    let change = change_of(file);

    let mut diff = String::new();
    let (mut added, mut removed) = (0, 0);
    for hunk in file["hunks"].as_array().into_iter().flatten() {
        let (old, new) = (side(hunk, "old"), side(hunk, "new"));
        let _ = writeln!(diff, "@@ -{},{} +{},{} @@", old.0, old.1, new.0, new.1);

        let lines = hunk["lines"].as_array().into_iter().flatten();
        for line in lines.filter_map(Value::as_str) {
            added += usize::from(line.starts_with('+'));
            removed += usize::from(line.starts_with('-'));
            diff.push_str(line);
            diff.push('\n');
        }
    }

    Some(ChangedFile {
        language: language(Path::new(&path)).to_string(),
        path,
        change,
        diff: (!diff.is_empty()).then_some(diff),
        added: count(added),
        removed: count(removed),
    })
}

/// Where a section starts on one side and how many lines it has there. A side without lines
/// starts at 0, as Git has it; Claude Code says 1 in some versions (seen 2026-12-15).
fn side(hunk: &Value, which: &str) -> (u64, u64) {
    let start = hunk[format!("{which}Start")].as_u64().unwrap_or_default();
    let lines = hunk[format!("{which}Lines")].as_u64().unwrap_or_default();

    match (start, lines) {
        (1, 0) => (0, 0),
        place => place,
    }
}

fn count(number: usize) -> u32 {
    u32::try_from(number).unwrap_or(u32::MAX)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn changes(said: &Value) -> Option<BashChanges> {
        of_result(&json!({ "stdout": "", "bashEditDiff": said }))
    }

    #[test]
    fn an_edited_file_comes_with_its_diff_and_the_number_of_its_lines() {
        let found = changes(&json!({
            "files": [{"filePath": "/work/a.rs", "hunks": [{
                "oldStart": 1, "oldLines": 3, "newStart": 1, "newLines": 4,
                "lines": [" one", "-two", "+TWO", "+and", " three"],
            }]}],
            "moreFiles": 0,
            "changedFiles": ["/work/a.rs"],
        }));

        assert_eq!(
            found,
            Some(BashChanges {
                files: vec![ChangedFile {
                    path: "/work/a.rs".to_string(),
                    language: "rust".to_string(),
                    change: FileChange::Edited,
                    diff: Some("@@ -1,3 +1,4 @@\n one\n-two\n+TWO\n+and\n three\n".to_string()),
                    added: 2,
                    removed: 1,
                }],
                more: 0,
            })
        );
    }

    #[test]
    fn a_new_and_a_deleted_file_have_nothing_on_their_other_side() {
        let found = changes(&json!({
            "files": [
                {"filePath": "/work/new", "created": true, "hunks": [{
                    "oldStart": 1, "oldLines": 0, "newStart": 1, "newLines": 1, "lines": ["+x"],
                }]},
                {"filePath": "/work/gone", "deleted": true, "hunks": [{
                    "oldStart": 1, "oldLines": 1, "newStart": 1, "newLines": 0, "lines": ["-x"],
                }]},
            ],
            "moreFiles": 0,
        }))
        .unwrap();

        assert_eq!(found.files[0].change, FileChange::Created);
        assert_eq!(
            found.files[0].diff.as_deref(),
            Some("@@ -0,0 +1,1 @@\n+x\n")
        );
        assert_eq!(found.files[1].change, FileChange::Deleted);
        assert_eq!(
            found.files[1].diff.as_deref(),
            Some("@@ -1,1 +0,0 @@\n-x\n")
        );
    }

    #[test]
    fn a_file_without_a_diff_is_named_with_what_happened_to_it() {
        let found = changes(&json!({
            "files": [],
            "moreFiles": 3,
            "changedFiles": ["/work/a.png", "/work/b.png", "/work/c.png"],
            "createdFiles": ["/work/a.png"],
            "deletedFiles": ["/work/b.png"],
        }))
        .unwrap();

        let files: Vec<_> = found
            .files
            .iter()
            .map(|file| (file.path.as_str(), file.change, file.diff.is_some()))
            .collect();
        assert_eq!(
            files,
            [
                ("/work/a.png", FileChange::Created, false),
                ("/work/b.png", FileChange::Deleted, false),
                ("/work/c.png", FileChange::Edited, false),
            ]
        );
        assert_eq!(found.more, 0);
    }

    #[test]
    fn a_file_that_is_named_twice_is_there_once() {
        let file = json!({"filePath": "/work/a", "hunks": []});

        let found = changes(&json!({
            "files": [file, file], "moreFiles": 0, "changedFiles": ["/work/a", "/work/b", "/work/b"],
        }))
        .unwrap();

        let paths: Vec<&str> = found.files.iter().map(|file| file.path.as_str()).collect();
        assert_eq!(paths, ["/work/a", "/work/b"]);
    }

    #[test]
    fn of_very_many_files_the_first_are_named_and_the_rest_is_counted() {
        let named: Vec<String> = (0..200).map(|number| format!("/work/{number}")).collect();

        let found = changes(&json!({
            "files": [], "moreFiles": 3736, "changedFiles": named,
        }))
        .unwrap();

        assert_eq!(found.files.len(), MOST_FILES);
        assert_eq!(found.more, 3716);
    }

    #[test]
    fn a_command_that_changed_nothing_has_no_changes() {
        assert_eq!(of_result(&json!({ "stdout": "hi" })), None);
        assert_eq!(changes(&json!({ "files": [], "moreFiles": 0 })), None);
        assert_eq!(
            changes(&json!({ "files": [], "moreFiles": 0, "unavailable": true })),
            None
        );
    }
}
