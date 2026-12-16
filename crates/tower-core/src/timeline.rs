//! The timeline of what a session changed: files, Git branches, commits, pushes and stashes,
//! and the questions Claude asked the user on the way.
//!
//! It is read from the text of the session's transcript alone, from the tool calls Claude
//! made. Nothing is run and no file is looked at, so the timeline says what the session
//! *asked for*. It follows these readings:
//!
//! - Every action is one event. Nothing is merged, so a file that was edited five times
//!   shows up five times.
//! - Tool calls of subagents (`isSidechain`) count: they change the same files.
//! - A tool call that failed keeps its events, marked as `failed`. For a command line with
//!   several commands the mark cannot say which of them failed.
//! - Moving a file (`mv`, `git mv`) deletes the source and creates the target.
//! - `git stash pop` applies a stash and drops it, so it is an update and a deletion.
//! - A branch deleted on the remote (`git push origin --delete x`) is named `origin/x`.
//! - A question (`AskUserQuestion`) is one event with all its questions; once answered, each
//!   question carries its answer.
//!
//! The transcript format is internal to Claude Code and changes. Whatever is not known is
//! skipped; reading never fails.
//!
//! Deliberately not recognised, because the text of a command does not say it cheaply and
//! certainly:
//!
//! - files written by redirections (`> file`), `tee`, `sed -i`, `touch`, `cp`, `mkdir`,
//!   `rmdir`, `find -delete`, `xargs`, build tools and scripts;
//! - files that Git changes: `git restore`, `git checkout -- file`, `git clean`,
//!   `git apply`, and whatever a checkout, merge, pull or reset does to the working tree;
//! - commits made by `git cherry-pick`, `git revert`, `git am` or a finished merge or
//!   rebase; tags and worktrees;
//! - commands inside `$(...)`, backticks, `bash -c "..."`, `eval`, aliases and functions;
//! - what variables and patterns stand for: `rm $file` and `rm *.log` are reported as written;
//! - `mv -t folder file`, and whether the target of a `mv` is an existing folder;
//! - a checkout of a branch whose name looks like a path (`git checkout docs/v1.x`).

mod command;
mod edits;
mod files;
mod git;
pub(crate) mod shell;
pub(crate) mod time;
mod touches;

use std::collections::{HashMap, HashSet};
use std::ops::Range;

use serde::Serialize;
use serde_json::Value;
use specta::Type;

pub use edits::{FileEdit, file_edits};
pub use touches::{FileAction, FileTouch, file_touches};

/// One change a session made.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimelineEvent {
    /// What happened.
    pub kind: TimelineKind,
    /// What it happened to: the file's path, the branch's name, the commit's message (its
    /// first line), the remote and branch of a push, the stash's message or name. All as
    /// written in the tool call. Empty if the command does not say.
    ///
    /// A branch update that is not a plain switch to the branch says what was done instead,
    /// such as `merge feature`, `reset --hard HEAD~1` or `branch -m old new`.
    pub subject: String,
    /// When, in seconds since 1970 (UTC). `None` if the transcript line has no time.
    pub at_seconds: Option<u32>,
    /// The id of the tool call that did it, so the UI can show that call in full.
    pub tool_id: String,
    /// The tool call failed, so this most likely did not happen.
    pub failed: bool,
}

/// What kind of change an event is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TimelineKind {
    FileCreated,
    FileChanged,
    FileDeleted,
    BranchCreated,
    /// Switched to, renamed, reset, merged or rebased, or pulled into.
    BranchUpdated,
    BranchDeleted,
    Commit,
    Push,
    StashCreated,
    /// Applied to the working tree.
    StashUpdated,
    StashDeleted,
    /// Claude asked the user something and waited for the answer.
    Question,
}

/// A change as a tool call's input describes it, before it is known when it happened and
/// whether it worked.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Change {
    kind: TimelineKind,
    subject: String,
}

impl Change {
    fn new(kind: TimelineKind, subject: &str) -> Self {
        Self {
            kind,
            subject: subject.to_string(),
        }
    }
}

/// The changes a session made, oldest first, read from the text of its transcript.
pub fn timeline(transcript: &str) -> Vec<TimelineEvent> {
    let mut reader = Reader::default();

    // Only lines with tool calls or their results are worth reading as JSON. A result
    // names its call as `tool_use_id`, so one word finds both.
    for line in transcript.lines().filter(|line| line.contains("tool_use")) {
        let Ok(entry) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        let Some(blocks) = entry["message"]["content"].as_array() else {
            continue;
        };

        for block in blocks {
            match block["type"].as_str() {
                Some("tool_use") => reader.tool_called(&entry, block),
                Some("tool_result") => reader.tool_returned(&entry, block),
                _ => {}
            }
        }
    }

    reader.events
}

/// Collects the events while the transcript is read from top to bottom.
#[derive(Default)]
struct Reader {
    events: Vec<TimelineEvent>,
    /// Where the events of a tool call are in `events`, to correct them when its result
    /// comes.
    events_of_call: HashMap<String, Range<usize>>,
    /// The files the session has read or written so far. Writing one of them changes it;
    /// writing any other file most likely creates it.
    known_files: HashSet<String>,
    /// The questions of each question call, in their order, to put the answers to them.
    questions_of_call: HashMap<String, Vec<String>>,
}

impl Reader {
    fn tool_called(&mut self, entry: &Value, block: &Value) {
        let (Some(tool_id), Some(tool)) = (block["id"].as_str(), block["name"].as_str()) else {
            return;
        };
        // Should a transcript hold a call twice, it still happened once.
        if self.events_of_call.contains_key(tool_id) {
            return;
        }

        let changes = if tool == "AskUserQuestion" {
            let questions = questions_of(&block["input"]);
            let asked = (!questions.is_empty()).then(|| {
                vec![Change::new(
                    TimelineKind::Question,
                    &asked(&questions, &Value::Null),
                )]
            });
            self.questions_of_call
                .insert(tool_id.to_string(), questions);
            asked.unwrap_or_default()
        } else {
            self.changes(tool, &block["input"])
        };
        if changes.is_empty() {
            return;
        }

        let at_seconds = entry["timestamp"]
            .as_str()
            .and_then(time::seconds_since_1970);
        let first = self.events.len();
        for change in changes {
            self.remember(&change);
            self.events.push(TimelineEvent {
                kind: change.kind,
                subject: change.subject,
                at_seconds,
                tool_id: tool_id.to_string(),
                failed: false,
            });
        }
        self.events_of_call
            .insert(tool_id.to_string(), first..self.events.len());
    }

    fn changes(&mut self, tool: &str, input: &Value) -> Vec<Change> {
        match tool {
            "Read" => {
                if let Some(path) = input["file_path"].as_str() {
                    self.known_files.insert(path.to_string());
                }
                Vec::new()
            }
            "Write" => file_change(&input["file_path"], |path| {
                if self.known_files.contains(path) {
                    TimelineKind::FileChanged
                } else {
                    TimelineKind::FileCreated
                }
            }),
            "Edit" | "MultiEdit" => file_change(&input["file_path"], |_| TimelineKind::FileChanged),
            "NotebookEdit" => file_change(&input["notebook_path"], |_| TimelineKind::FileChanged),
            "Bash" => command::changes(input["command"].as_str().unwrap_or_default()),
            _ => Vec::new(),
        }
    }

    fn remember(&mut self, change: &Change) {
        match change.kind {
            TimelineKind::FileCreated | TimelineKind::FileChanged => {
                self.known_files.insert(change.subject.clone());
            }
            TimelineKind::FileDeleted => {
                self.known_files.remove(&change.subject);
            }
            _ => {}
        }
    }

    fn tool_returned(&mut self, entry: &Value, block: &Value) {
        let Some(tool_id) = block["tool_use_id"].as_str() else {
            return;
        };
        let Some(events) = self
            .events_of_call
            .get(tool_id)
            .and_then(|range| self.events.get_mut(range.clone()))
        else {
            return;
        };

        let failed = block["is_error"] == true;
        let written = written_file(&entry["toolUseResult"]);
        let answers = &entry["toolUseResult"]["answers"];
        let questions = self.questions_of_call.get(tool_id);
        for event in events {
            event.failed = failed;

            if let (TimelineKind::Question, Some(questions)) = (event.kind, questions)
                && answers.is_object()
            {
                event.subject = asked(questions, answers);
            }

            // Claude Code knows whether the file was there; the guess made at the call is
            // only needed while the result is missing or says nothing.
            if let Some((path, kind)) = written
                && event.subject == path
                && is_guess_of_a_write(event.kind)
            {
                event.kind = kind;
            }
        }
    }
}

fn file_change(path: &Value, kind: impl Fn(&str) -> TimelineKind) -> Vec<Change> {
    match path.as_str() {
        Some(path) => vec![Change::new(kind(path), path)],
        None => Vec::new(),
    }
}

/// What the `Write` tool reports beside its result: the file and whether it was new.
fn written_file(tool_use_result: &Value) -> Option<(&str, TimelineKind)> {
    let path = tool_use_result["filePath"].as_str()?;
    let kind = match tool_use_result["type"].as_str()? {
        "create" => TimelineKind::FileCreated,
        "update" => TimelineKind::FileChanged,
        _ => return None,
    };

    Some((path, kind))
}

/// The questions a question call asks, in their order.
fn questions_of(input: &Value) -> Vec<String> {
    input["questions"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|question| question["question"].as_str())
        .map(str::trim)
        .filter(|question| !question.is_empty())
        .map(str::to_string)
        .collect()
}

/// What a question event says: each question, with its answer behind an arrow once there is
/// one, separated by a dot.
fn asked(questions: &[String], answers: &Value) -> String {
    questions
        .iter()
        .map(|question| match answers[question.as_str()].as_str() {
            Some(answer) if !answer.trim().is_empty() => format!("{question} → {}", answer.trim()),
            _ => question.clone(),
        })
        .collect::<Vec<_>>()
        .join(" · ")
}

fn is_guess_of_a_write(kind: TimelineKind) -> bool {
    matches!(kind, TimelineKind::FileCreated | TimelineKind::FileChanged)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_question_is_an_event_that_carries_its_answers_once_given() {
        let call = json!({"timestamp": "2026-12-14T09:00:00.000Z", "message": {"content": [{"type": "tool_use", "id": "q1", "name": "AskUserQuestion", "input": {"questions": [
            {"question": "Welche Farbe?", "options": []},
            {"question": "Wie groß?", "options": []},
        ]}}]}})
        .to_string();
        let answer = json!({"message": {"content": [{"type": "tool_result", "tool_use_id": "q1", "content": "answered", "is_error": false}]},
            "toolUseResult": {"answers": {"Welche Farbe?": "Blau", "Wie groß?": " "}}})
        .to_string();

        let asked = timeline(&call);
        let answered = timeline(&format!("{call}\n{answer}"));

        assert_eq!(asked.len(), 1);
        assert_eq!(asked[0].kind, TimelineKind::Question);
        assert_eq!(asked[0].subject, "Welche Farbe? · Wie groß?");
        assert_eq!(asked[0].tool_id, "q1");
        assert_eq!(answered[0].subject, "Welche Farbe? → Blau · Wie groß?");
        assert!(!answered[0].failed);
    }

    #[test]
    fn a_question_without_questions_is_no_event() {
        let call = json!({"message": {"content": [{"type": "tool_use", "id": "q1", "name": "AskUserQuestion", "input": {"questions": [{"question": " "}]}}]}})
            .to_string();

        assert_eq!(timeline(&call), Vec::new());
    }

    const TIME: &str = "2026-12-06T12:30:52.123Z";
    const TIME_IN_SECONDS: u32 = 1_796_560_252;

    /// A transcript line in which Claude calls a tool.
    fn call(tool_id: &str, tool: &str, input: &Value) -> String {
        json!({
            "type": "assistant",
            "timestamp": TIME,
            "message": {"content": [
                {"type": "text", "text": "On it."},
                {"type": "tool_use", "id": tool_id, "name": tool, "input": input},
            ]},
        })
        .to_string()
    }

    fn bash(tool_id: &str, command_line: &str) -> String {
        call(tool_id, "Bash", &json!({"command": command_line}))
    }

    fn write(tool_id: &str, path: &str) -> String {
        call(
            tool_id,
            "Write",
            &json!({"file_path": path, "content": "x"}),
        )
    }

    /// A transcript line with the result of a tool call.
    fn result(tool_id: &str, failed: bool) -> String {
        json!({
            "type": "user",
            "message": {"content": [
                {"type": "tool_result", "tool_use_id": tool_id, "content": "done", "is_error": failed},
            ]},
        })
        .to_string()
    }

    /// The result of a `Write` call as Claude Code stores it, with what it did to the file.
    fn write_result(tool_id: &str, path: &str, what: &str) -> String {
        json!({
            "type": "user",
            "toolUseResult": {"type": what, "filePath": path},
            "message": {"content": [
                {"type": "tool_result", "tool_use_id": tool_id, "content": "done"},
            ]},
        })
        .to_string()
    }

    fn kinds_and_subjects(events: &[TimelineEvent]) -> Vec<(TimelineKind, &str)> {
        events
            .iter()
            .map(|event| (event.kind, event.subject.as_str()))
            .collect()
    }

    #[test]
    fn the_first_write_of_an_unknown_file_creates_it() {
        let transcript = write("t1", "/work/new.rs");

        let events = timeline(&transcript);

        assert_eq!(
            events,
            vec![TimelineEvent {
                kind: TimelineKind::FileCreated,
                subject: "/work/new.rs".to_string(),
                at_seconds: Some(TIME_IN_SECONDS),
                tool_id: "t1".to_string(),
                failed: false,
            }]
        );
    }

    #[test]
    fn a_second_write_of_a_file_changes_it() {
        let transcript = [write("t1", "/work/a.rs"), write("t2", "/work/a.rs")].join("\n");

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![
                (TimelineKind::FileCreated, "/work/a.rs"),
                (TimelineKind::FileChanged, "/work/a.rs"),
            ]
        );
    }

    #[test]
    fn a_write_of_a_file_that_was_read_before_changes_it() {
        let read = call("t1", "Read", &json!({"file_path": "/work/a.rs"}));
        let transcript = [read, write("t2", "/work/a.rs")].join("\n");

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![(TimelineKind::FileChanged, "/work/a.rs")]
        );
    }

    #[test]
    fn a_write_of_a_file_that_was_deleted_before_creates_it_again() {
        let transcript = [
            write("t1", "/work/a.rs"),
            bash("t2", "rm /work/a.rs"),
            write("t3", "/work/a.rs"),
        ]
        .join("\n");

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![
                (TimelineKind::FileCreated, "/work/a.rs"),
                (TimelineKind::FileDeleted, "/work/a.rs"),
                (TimelineKind::FileCreated, "/work/a.rs"),
            ]
        );
    }

    #[test]
    fn the_result_of_a_write_says_that_the_file_was_there_already() {
        let transcript = [
            write("t1", "/work/old.rs"),
            write_result("t1", "/work/old.rs", "update"),
        ]
        .join("\n");

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![(TimelineKind::FileChanged, "/work/old.rs")]
        );
    }

    #[test]
    fn the_result_of_a_write_says_that_the_file_was_new() {
        let read = call("t1", "Read", &json!({"file_path": "/work/gone.rs"}));
        let transcript = [
            read,
            write("t2", "/work/gone.rs"),
            write_result("t2", "/work/gone.rs", "create"),
        ]
        .join("\n");

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![(TimelineKind::FileCreated, "/work/gone.rs")]
        );
    }

    #[test]
    fn edits_change_their_file() {
        let transcript = [
            call("t1", "Edit", &json!({"file_path": "/work/a.rs"})),
            call("t2", "MultiEdit", &json!({"file_path": "/work/b.rs"})),
            call(
                "t3",
                "NotebookEdit",
                &json!({"notebook_path": "/work/c.ipynb"}),
            ),
        ]
        .join("\n");

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![
                (TimelineKind::FileChanged, "/work/a.rs"),
                (TimelineKind::FileChanged, "/work/b.rs"),
                (TimelineKind::FileChanged, "/work/c.ipynb"),
            ]
        );
    }

    #[test]
    fn a_command_line_yields_one_event_for_each_change_in_it() {
        let transcript = bash(
            "t1",
            "cd /work && git checkout -b topic && rm \"my file.txt\" && git push -u origin topic",
        );

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![
                (TimelineKind::BranchCreated, "topic"),
                (TimelineKind::FileDeleted, "my file.txt"),
                (TimelineKind::Push, "origin topic"),
            ]
        );
    }

    #[test]
    fn a_commit_is_named_after_the_message_in_its_heredoc() {
        let transcript = bash(
            "t1",
            "git add -A && git commit -m \"$(cat <<'EOF'\nAdd the timeline\n\nIt's read from the transcript.\nEOF\n)\"",
        );

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![(TimelineKind::Commit, "Add the timeline")]
        );
    }

    #[test]
    fn stashes_are_created_updated_and_deleted() {
        let transcript = [
            bash("t1", "git stash push -m wip"),
            bash("t2", "git stash apply"),
            bash("t3", "git stash drop"),
        ]
        .join("\n");

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![
                (TimelineKind::StashCreated, "wip"),
                (TimelineKind::StashUpdated, ""),
                (TimelineKind::StashDeleted, ""),
            ]
        );
    }

    #[test]
    fn branches_are_updated_and_deleted() {
        let transcript = bash("t1", "git switch main && git branch -d topic");

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![
                (TimelineKind::BranchUpdated, "main"),
                (TimelineKind::BranchDeleted, "topic"),
            ]
        );
    }

    #[test]
    fn commands_that_only_look_yield_no_events() {
        let transcript = [
            bash("t1", "git status && git stash list"),
            bash("t2", "ls -la"),
            bash("t3", "git checkout -- src/main.rs"),
            call("t4", "Grep", &json!({"pattern": "rm"})),
        ]
        .join("\n");

        let events = timeline(&transcript);

        assert_eq!(events, Vec::new());
    }

    #[test]
    fn a_failed_tool_call_marks_all_of_its_events() {
        let transcript = [bash("t1", "rm a.txt b.txt"), result("t1", true)].join("\n");

        let events = timeline(&transcript);

        let failed: Vec<bool> = events.iter().map(|event| event.failed).collect();
        assert_eq!(failed, vec![true, true]);
    }

    #[test]
    fn a_tool_call_that_worked_is_not_failed() {
        let transcript = [bash("t1", "rm a.txt"), result("t1", false)].join("\n");

        let events = timeline(&transcript);

        assert!(!events[0].failed);
    }

    #[test]
    fn a_tool_call_without_a_result_is_not_failed() {
        let transcript = bash("t1", "git commit -m x");

        let events = timeline(&transcript);

        assert_eq!(events.len(), 1);
        assert!(!events[0].failed);
    }

    #[test]
    fn a_result_only_marks_the_events_of_its_own_call() {
        let transcript = [
            bash("t1", "rm a.txt"),
            bash("t2", "rm b.txt"),
            result("t2", true),
        ]
        .join("\n");

        let events = timeline(&transcript);

        let failed: Vec<bool> = events.iter().map(|event| event.failed).collect();
        assert_eq!(failed, vec![false, true]);
    }

    #[test]
    fn lines_that_are_broken_or_unknown_are_skipped() {
        let transcript = [
            "not json but tool_use".to_string(),
            r#"{"type":"assistant","message":{"content":"tool_use as plain text"}}"#.to_string(),
            r#"{"type":"future","message":{"content":[{"type":"tool_use"},{"type":"tool_use","id":"t0","name":7},{"type":"tool_result"},{"type":"hologram"}]}}"#.to_string(),
            call("t1", "Write", &json!({"path": "wrong field"})),
            call("t2", "Bash", &json!({"command": ["not", "a", "text"]})),
            String::new(),
            bash("t3", "rm a.txt"),
            result("t9", true),
        ]
        .join("\n");

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![(TimelineKind::FileDeleted, "a.txt")]
        );
    }

    #[test]
    fn an_event_of_a_line_without_time_has_none() {
        let transcript = r#"{"message":{"content":[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"git push"}}]}}"#;

        let events = timeline(transcript);

        assert_eq!(events.len(), 1);
        assert_eq!(events[0].at_seconds, None);
    }

    #[test]
    fn events_are_in_the_order_of_the_transcript() {
        let transcript = [
            bash("t1", "git commit -m first"),
            write("t2", "/work/second.rs"),
            bash("t3", "git commit -m third; git push"),
        ]
        .join("\n");

        let events = timeline(&transcript);

        let tool_ids: Vec<&str> = events.iter().map(|event| event.tool_id.as_str()).collect();
        assert_eq!(tool_ids, vec!["t1", "t2", "t3", "t3"]);
    }

    #[test]
    fn tool_calls_of_subagents_count() {
        let transcript = json!({
            "type": "assistant",
            "isSidechain": true,
            "message": {"content": [
                {"type": "tool_use", "id": "t1", "name": "Edit", "input": {"file_path": "/work/a.rs"}},
            ]},
        })
        .to_string();

        let events = timeline(&transcript);

        assert_eq!(
            kinds_and_subjects(&events),
            vec![(TimelineKind::FileChanged, "/work/a.rs")]
        );
    }

    #[test]
    fn a_tool_call_that_is_written_twice_counts_once() {
        let transcript = [bash("t1", "git push"), bash("t1", "git push")].join("\n");

        let events = timeline(&transcript);

        assert_eq!(events.len(), 1);
    }

    #[test]
    fn events_reach_the_ui_in_camel_case() {
        let events = timeline(&bash("t1", "git stash"));

        let serialized = serde_json::to_value(&events).unwrap();

        assert_eq!(
            serialized,
            json!([{
                "kind": "stashCreated",
                "subject": "",
                "atSeconds": TIME_IN_SECONDS,
                "toolId": "t1",
                "failed": false,
            }])
        );
    }
}
