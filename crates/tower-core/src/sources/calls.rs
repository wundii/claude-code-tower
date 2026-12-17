//! The tool calls of one transcript that the sources need, with what came back.

use serde_json::Value;

use crate::timeline::time::millis_since_1970;

/// One tool call and its result.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Call {
    pub id: String,
    pub name: String,
    pub input: Value,
    /// When Claude made the call, in milliseconds since 1970. `None` if the line does not say.
    pub at_millis: Option<u64>,
    /// The text that came back. Empty while it runs or if it was cut off.
    pub output: String,
    pub failed: bool,
    /// What Claude Code recorded about the result besides its text (`toolUseResult`).
    pub recorded: Value,
}

impl Call {
    pub fn at_seconds(&self) -> Option<u32> {
        self.at_millis
            .and_then(|millis| u32::try_from(millis / 1_000).ok())
    }
}

/// The calls of the named tools in a transcript, in the order they were made.
pub(crate) fn calls(transcript: &str, tools: &[&str]) -> Vec<Call> {
    let mut found: Vec<Call> = Vec::new();

    for line in transcript.lines() {
        let may_call =
            line.contains("\"tool_use\"") && tools.iter().any(|tool| line.contains(tool));
        let may_answer = !found.is_empty() && line.contains("\"tool_result\"");
        if !may_call && !may_answer {
            continue;
        }
        let Ok(entry) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        let Some(blocks) = entry["message"]["content"].as_array() else {
            continue;
        };

        // Only Claude's own answers make calls. Other lines repeat them, e.g. a record of what
        // was sent to the API, and would list a call twice.
        let from_claude = entry["type"] == "assistant";
        let at_millis = entry["timestamp"].as_str().and_then(millis_since_1970);
        for block in blocks {
            if from_claude
                && block["type"] == "tool_use"
                && let Some(name) = block["name"].as_str().filter(|name| tools.contains(name))
                && !found.iter().any(|call| block["id"] == call.id.as_str())
            {
                found.push(Call {
                    id: block["id"].as_str().unwrap_or_default().to_string(),
                    name: name.to_string(),
                    input: block["input"].clone(),
                    at_millis,
                    output: String::new(),
                    failed: false,
                    recorded: Value::Null,
                });
            } else if block["type"] == "tool_result"
                && let Some(call) = found
                    .iter_mut()
                    .rev()
                    .find(|call| block["tool_use_id"] == call.id.as_str())
            {
                call.output = result_text(&block["content"]);
                call.failed = block["is_error"] == true;
                call.recorded = entry["toolUseResult"].clone();
            }
        }
    }

    found
}

/// A result is a text, or a list of blocks of which the texts count.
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

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn takes_each_call_once_and_only_from_claudes_answers() {
        let call =
            json!({"type": "tool_use", "id": "t1", "name": "WebSearch", "input": {"query": "law"}});
        let transcript = [
            json!({"type": "assistant", "message": {"content": [call.clone()]}}),
            json!({"type": "user", "message": {"content": [
                {"type": "tool_result", "tool_use_id": "t1", "content": "found"}]}}),
            json!({"type": "api-request-blob", "message": {"content": [call.clone()]}}),
            json!({"type": "assistant", "message": {"content": [call]}}),
        ]
        .map(|line| line.to_string())
        .join("\n");

        let found = calls(&transcript, &["WebSearch"]);

        assert_eq!(found.len(), 1);
        assert_eq!(found[0].output, "found");
    }

    #[test]
    fn finds_the_calls_of_the_named_tools_with_their_results() {
        let transcript = [
            json!({"type": "assistant", "timestamp": "2026-12-16T15:41:02.500Z", "message": {"content": [
                {"type": "tool_use", "id": "t1", "name": "WebSearch", "input": {"query": "law"}},
                {"type": "tool_use", "id": "t2", "name": "Read", "input": {"file_path": "/a"}}]}}),
            json!({"type": "user", "toolUseResult": {"query": "law"}, "message": {"content": [
                {"type": "tool_result", "tool_use_id": "t1", "content": [{"type": "text", "text": "found"}]}]}}),
        ]
        .map(|line| line.to_string())
        .join("\n");

        let found = calls(&transcript, &["WebSearch", "WebFetch"]);

        assert_eq!(
            found,
            vec![Call {
                id: "t1".to_string(),
                name: "WebSearch".to_string(),
                input: json!({"query": "law"}),
                at_millis: Some(1_797_435_662_500),
                output: "found".to_string(),
                failed: false,
                recorded: json!({"query": "law"}),
            }]
        );
        assert_eq!(found[0].at_seconds(), Some(1_797_435_662));
    }

    #[test]
    fn a_call_whose_result_is_an_error_failed() {
        let transcript = [
            json!({"type": "assistant", "message": {"content": [
                {"type": "tool_use", "id": "t1", "name": "WebFetch", "input": {"url": "https://example.org"}}]}}),
            json!({"type": "user", "message": {"content": [
                {"type": "tool_result", "tool_use_id": "t1", "is_error": true, "content": "No data for 30s."}]}}),
        ]
        .map(|line| line.to_string())
        .join("\n");

        let found = calls(&transcript, &["WebFetch"]);

        assert!(found[0].failed);
        assert_eq!(found[0].output, "No data for 30s.");
    }
}
