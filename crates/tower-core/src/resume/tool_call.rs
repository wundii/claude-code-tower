//! One tool call of a session in full: everything Claude handed to the tool and what came
//! back. Read from the transcript when the user asks for it, so that conversations in memory
//! stay as short as their one line per tool call.

use serde::Serialize;
use serde_json::Value;

use crate::conversation::{Question, questions};
use crate::timeline::time::millis_since_1970;
use crate::tool_picture::RecordedCall;
use specta::Type;

/// The most characters of an output that are shown. A build log can be many megabytes.
const OUTPUT_LIMIT: usize = 200_000;

/// A tool call with all of its input and its output.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ToolCall {
    pub id: String,
    /// The tool's name, such as `Bash`.
    pub name: String,
    /// What Claude said the call is for (its field `description`), if it said so.
    pub description: Option<String>,
    /// The field that says most about the call, such as the command of `Bash` or the file of
    /// `Read`. `None` for a tool Tower knows no such field of.
    pub main_field: Option<ToolField>,
    /// The other fields Claude handed to the tool, sorted by name.
    pub fields: Vec<ToolField>,
    /// What the tool gave back. `None` while it runs, or if it was cut off.
    pub output: Option<String>,
    /// The output was longer than Tower shows; its end is missing.
    pub output_shortened: bool,
    /// How many lines the shown output has.
    pub output_lines: u32,
    pub failed: bool,
    /// The exit code a failed command names in the last line of its output.
    pub exit_code: Option<i32>,
    /// How long the tool took, from the call to its result, in milliseconds. `None` if the
    /// transcript does not give both times.
    pub duration_millis: Option<u32>,
    /// The questions, if the call is Claude's tool for asking the user. The UI shows them as
    /// in the conversation instead of the fields.
    pub questions: Option<Vec<Question>>,
    /// The answers the user gave, one per question in their order, once they are known.
    pub answers: Option<Vec<String>>,
}

/// One named value of a tool call's input.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ToolField {
    pub name: String,
    /// Text as it is, everything else as indented JSON.
    pub value: String,
    /// The language the value is written in, for colouring it. Empty if it is not known.
    pub language: String,
}

/// Finds the tool call in the lines of a transcript.
pub fn find(transcript: &str, tool_id: &str) -> Option<ToolCall> {
    let mut call: Option<ToolCall> = None;
    let mut called_at: Option<u64> = None;

    // Only lines that name the tool call are worth reading as JSON.
    for line in transcript.lines().filter(|line| line.contains(tool_id)) {
        let Ok(entry) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        let Some(blocks) = entry["message"]["content"].as_array() else {
            continue;
        };

        let at = entry["timestamp"].as_str().and_then(millis_since_1970);
        for block in blocks {
            if block["type"] == "tool_use" && block["id"] == tool_id {
                call = started(tool_id, block);
                called_at = at;
            } else if block["type"] == "tool_result"
                && block["tool_use_id"] == tool_id
                && let Some(call) = &mut call
            {
                finish(call, block, &entry["toolUseResult"]);
                call.duration_millis = called_at.zip(at).map(|(called, answered)| {
                    u32::try_from(answered.saturating_sub(called)).unwrap_or(u32::MAX)
                });
            }
        }
    }

    call
}

/// What the tool call handed over as it is, and the file's text before it if Claude Code
/// recorded that with the result.
pub fn recorded(transcript: &str, tool_id: &str) -> Option<RecordedCall> {
    let mut call: Option<RecordedCall> = None;

    for line in transcript.lines().filter(|line| line.contains(tool_id)) {
        let Ok(mut entry) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        let original = match entry["toolUseResult"]["originalFile"].take() {
            Value::String(text) => Some(text),
            _ => None,
        };
        let Some(blocks) = entry["message"]["content"].as_array_mut() else {
            continue;
        };

        for block in blocks {
            if block["type"] == "tool_use" && block["id"] == tool_id {
                call = Some(RecordedCall {
                    input: block["input"].take(),
                    original: None,
                });
            } else if block["type"] == "tool_result"
                && block["tool_use_id"] == tool_id
                && let Some(call) = &mut call
            {
                call.original.clone_from(&original);
            }
        }
    }

    call
}

fn started(tool_id: &str, block: &Value) -> Option<ToolCall> {
    let name = block["name"].as_str()?.to_string();
    let mut fields: Vec<ToolField> = block["input"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(field, value)| ToolField {
            name: field.clone(),
            value: field_text(value),
            language: language(&name, field).to_string(),
        })
        .collect();

    let description = take_field(&mut fields, "description").map(|field| field.value);
    let main_field = main_field_of(&name).and_then(|main| take_field(&mut fields, main));
    let asked = questions(&name, &block["input"]);

    Some(ToolCall {
        id: tool_id.to_string(),
        name,
        description,
        main_field,
        fields,
        output: None,
        output_shortened: false,
        output_lines: 0,
        failed: false,
        exit_code: None,
        duration_millis: None,
        questions: asked,
        answers: None,
    })
}

fn finish(call: &mut ToolCall, block: &Value, tool_use_result: &Value) {
    let output = result_text(&block["content"]);
    let shown: String = output.chars().take(OUTPUT_LIMIT).collect();

    call.output_shortened = shown.len() < output.len();
    call.output_lines = u32::try_from(shown.lines().count()).unwrap_or(u32::MAX);
    call.failed = block["is_error"] == true;
    call.exit_code = if call.failed { exit_code(&shown) } else { None };
    call.output = Some(shown);
    call.answers = answers(call.questions.as_deref(), &tool_use_result["answers"]);
}

/// The answers to the questions, in their order, as Claude Code recorded them by question.
/// `None` unless every question has one.
fn answers(questions: Option<&[Question]>, recorded: &Value) -> Option<Vec<String>> {
    questions?
        .iter()
        .map(|question| {
            recorded[question.question.as_str()]
                .as_str()
                .map(str::to_string)
        })
        .collect()
}

fn field_text(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        other => serde_json::to_string_pretty(other).unwrap_or_else(|_| other.to_string()),
    }
}

/// A result is a text, or a list of blocks of which only the texts can be shown.
fn result_text(content: &Value) -> String {
    match content {
        Value::String(text) => text.clone(),
        Value::Array(blocks) => blocks
            .iter()
            .filter_map(|block| block["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    }
}

/// Takes the field with this name out of the fields.
fn take_field(fields: &mut Vec<ToolField>, name: &str) -> Option<ToolField> {
    let index = fields.iter().position(|field| field.name == name)?;

    Some(fields.remove(index))
}

/// The field that says most about a call of the tool.
fn main_field_of(tool: &str) -> Option<&'static str> {
    match tool {
        "Bash" => Some("command"),
        "Read" | "Write" | "Edit" | "MultiEdit" => Some("file_path"),
        "NotebookEdit" | "NotebookRead" => Some("notebook_path"),
        "Grep" | "Glob" => Some("pattern"),
        "WebFetch" => Some("url"),
        "WebSearch" => Some("query"),
        "Task" | "Agent" => Some("prompt"),
        _ => None,
    }
}

/// The exit code Claude Code writes as the last line of a failed command's output, as
/// `Exit code 127`.
fn exit_code(output: &str) -> Option<i32> {
    output
        .lines()
        .rev()
        .find(|line| !line.trim().is_empty())?
        .trim()
        .strip_prefix("Exit code ")?
        .parse()
        .ok()
}

fn language(tool: &str, field: &str) -> &'static str {
    match (tool, field) {
        ("Bash", "command") => "bash",
        _ => "",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_question_call_carries_its_questions_and_the_answers_given() {
        let asked = r#"{"message":{"content":[{"type":"tool_use","id":"q1","name":"AskUserQuestion","input":{"questions":[{"question":"Welche Farbe?","header":"Farbe","multiSelect":false,"options":[{"label":"Blau","description":"kühl"},{"label":"Rot","description":""}]}]}}]}}"#;
        let answered = r#"{"message":{"content":[{"type":"tool_result","tool_use_id":"q1","content":"answered","is_error":false}]},"toolUseResult":{"answers":{"Welche Farbe?":"Blau"}}}"#;

        let open = find(asked, "q1").unwrap();
        let done = find(&format!("{asked}\n{answered}"), "q1").unwrap();

        let questions = open.questions.expect("the questions of the call");
        assert_eq!(questions[0].question, "Welche Farbe?");
        assert_eq!(questions[0].options[0].label, "Blau");
        assert_eq!(open.answers, None);
        assert_eq!(done.answers, Some(vec!["Blau".to_string()]));
        assert_eq!(find(USE, "t1").unwrap().questions, None);
    }

    #[test]
    fn a_recorded_call_carries_its_input_and_the_text_before_it() {
        let edit = r#"{"message":{"content":[{"type":"tool_use","id":"e1","name":"Edit","input":{"old_string":"a","new_string":"b"}}]}}"#;
        let done = r#"{"message":{"content":[{"type":"tool_result","tool_use_id":"e1","content":"ok"}]},"toolUseResult":{"originalFile":"a c"}}"#;

        let open = recorded(edit, "e1").unwrap();
        let finished = recorded(&format!("{edit}\n{done}"), "e1").unwrap();

        assert_eq!(open.input["old_string"], "a");
        assert_eq!(open.original, None);
        assert_eq!(finished.original, Some("a c".to_string()));
        assert_eq!(recorded(edit, "e2"), None);
    }

    const USE: &str = r#"{"type":"assistant","message":{"content":[{"type":"text","text":"ok"},{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"make test \\\n  && make check","description":"Runs the tests","timeout":5000}}]}}"#;

    fn result(content: &str, failed: bool) -> String {
        format!(
            r#"{{"type":"user","message":{{"content":[{{"type":"tool_result","tool_use_id":"t1","content":{content},"is_error":{failed}}}]}}}}"#
        )
    }

    #[test]
    fn reads_everything_claude_handed_to_the_tool() {
        let call = find(USE, "t1").unwrap();

        assert_eq!(call.name, "Bash");
        assert_eq!(call.description.as_deref(), Some("Runs the tests"));
        let main = call.main_field.expect("the command");
        assert_eq!(main.name, "command");
        assert_eq!(main.value, "make test \\\n  && make check");
        assert_eq!(main.language, "bash");
        assert_eq!(call.fields.len(), 1);
        assert_eq!(call.fields[0].name, "timeout");
        assert_eq!(call.fields[0].value, "5000");
        assert_eq!(call.fields[0].language, "");
    }

    #[test]
    fn a_tool_without_a_main_field_keeps_all_its_fields() {
        let used = r#"{"message":{"content":[{"type":"tool_use","id":"m1","name":"mcp__jira__search","input":{"query":"FBDEV","limit":5}}]}}"#;

        let call = find(used, "m1").unwrap();

        assert_eq!(call.main_field, None);
        assert_eq!(call.description, None);
        assert_eq!(call.fields.len(), 2);
    }

    #[test]
    fn knows_the_exit_code_of_a_failed_command_and_how_long_it_took() {
        let called = USE.replace(
            r#"{"type":"assistant","#,
            r#"{"type":"assistant","timestamp":"2026-12-06T12:30:52.100Z","#,
        );
        let answered = result(r#""make: Kommando nicht gefunden\n\nExit code 127""#, true).replace(
            r#"{"type":"user","#,
            r#"{"type":"user","timestamp":"2026-12-06T12:30:52.500Z","#,
        );

        let call = find(&format!("{called}\n{answered}"), "t1").unwrap();

        assert_eq!(call.exit_code, Some(127));
        assert_eq!(call.duration_millis, Some(400));
        assert_eq!(call.output_lines, 3);
    }

    #[test]
    fn a_command_that_did_not_fail_has_no_exit_code() {
        let transcript = format!("{USE}\n{}", result(r#""Exit code 0""#, false));

        let call = find(&transcript, "t1").unwrap();

        assert_eq!(call.exit_code, None);
        assert_eq!(call.duration_millis, None);
    }

    #[test]
    fn a_tool_call_without_a_result_has_no_output_yet() {
        let call = find(USE, "t1").unwrap();

        assert_eq!(call.output, None);
        assert!(!call.failed);
    }

    #[test]
    fn reads_the_output_of_a_tool_call() {
        let transcript = format!("{USE}\n{}", result(r#""180 passed""#, false));

        let call = find(&transcript, "t1").unwrap();

        assert_eq!(call.output.as_deref(), Some("180 passed"));
        assert!(!call.failed);
    }

    #[test]
    fn joins_the_texts_of_an_output_in_blocks_and_knows_a_failure() {
        let blocks =
            r#"[{"type":"text","text":"one"},{"type":"image"},{"type":"text","text":"two"}]"#;
        let transcript = format!("{USE}\n{}", result(blocks, true));

        let call = find(&transcript, "t1").unwrap();

        assert_eq!(call.output.as_deref(), Some("one\ntwo"));
        assert!(call.failed);
    }

    #[test]
    fn shortens_an_output_that_is_too_long() {
        let long = format!("\"{}\"", "x".repeat(OUTPUT_LIMIT + 10));
        let transcript = format!("{USE}\n{}", result(&long, false));

        let call = find(&transcript, "t1").unwrap();

        assert_eq!(call.output.map(|output| output.len()), Some(OUTPUT_LIMIT));
        assert!(call.output_shortened);
    }

    #[test]
    fn does_not_know_a_tool_call_the_transcript_lacks() {
        assert_eq!(find(USE, "t2"), None);
        assert_eq!(find("not json t1", "t1"), None);
    }
}
