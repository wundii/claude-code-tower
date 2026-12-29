//! Reads the lines Claude Code prints in structured mode (`--output-format stream-json`) and
//! the entries of its transcripts, which carry messages in the same shape (ADR 0003).
//!
//! Only this module knows that format. The rest of the core sees [`StreamEvent`]. Lines of a
//! kind Tower does not use, or does not know, yield nothing.

use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::bash_changes::{self, BashChanges};
use crate::session_details::{self, PermissionMode, SessionDetails};
use crate::slash_commands::{self, NamedCommands};
use crate::usage::{self, UsageReport};
use crate::workflow::{self, WorkflowReport};

/// Something that happened in a conversation.
#[derive(Debug, Clone, PartialEq)]
pub enum StreamEvent {
    /// The next piece of an answer that is still being written.
    TextDelta(String),
    /// A finished piece of text of an answer.
    Text(String),
    /// Claude calls a tool.
    ToolUse {
        id: String,
        name: String,
        input: Value,
    },
    /// A tool call came back.
    ToolResult { id: String, failed: bool },
    /// Files changed while the Bash command of this tool call ran.
    FilesChanged { id: String, changes: BashChanges },
    /// How many tokens the subagent of this tool call has used so far (spec 0032, WK6).
    AgentTokens { id: String, tokens: u32 },
    /// Claude Code asks before it goes on: for a permission, or with a question of Claude.
    /// It waits for the answer that names `request_id`.
    Request {
        request_id: String,
        tool: String,
        input: Value,
    },
    /// Something a subagent did. `agent` is the id of the tool call that started it; the
    /// event is a text, a tool call or a tool's result of the subagent.
    Subagent {
        agent: String,
        event: Box<StreamEvent>,
    },
    /// Work began that runs beside the turn: a subagent or a shell.
    TaskStarted(BackgroundTask),
    /// What is new about such work. `backgrounded` says whether it now runs in the
    /// background, `ended` that it is over.
    TaskChanged {
        id: String,
        backgrounded: Option<bool>,
        ended: bool,
    },
    /// What is new about a workflow: its start, its state or its end (spec 0032).
    Workflow(WorkflowReport),
    /// The commands the process takes, named as it starts.
    Commands(NamedCommands),
    /// What the line says about the session: its model, its context, its cost.
    Details(SessionDetails),
    /// Claude Code did not change to the permission mode Tower asked for.
    ModeRefused {
        mode: PermissionMode,
        reason: String,
    },
    /// How much of the account's limits is used, as Claude Code says after a turn.
    Usage(UsageReport),
    /// Claude Code made the conversation shorter to free its context (`/compact`).
    Compacted,
    /// What Claude Code goes on with after it compacted the conversation: its summary of what
    /// was said before. It comes right after `Compacted`.
    CompactSummary(String),
    /// The model finished one answer of the turn and wrote this many tokens for it (seen
    /// 2026-12-06: `message_delta` names `usage.output_tokens` once per answer).
    Written { tokens: u32 },
    /// The turn is over. `error` says why, if it did not end well.
    TurnEnded { error: Option<String> },
    /// The turn is over because the user stopped it.
    TurnStopped,
    /// What Claude Code expects the user to write next. It comes after the end of a turn.
    Suggestion(String),
    /// The process names the id of the conversation it works on. It does so before every
    /// turn (`system`/`init`).
    Started { session_id: String },
    /// Claude Code began a new conversation (`/clear`). Its id comes with the next
    /// `Started`; the line itself still names the old one (seen 2026-12-12).
    ConversationReset,
}

/// Claude Code says that a tool is about to run or that it ran, and waits for the answer that
/// names `request_id` (ADR 0023).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Hook {
    pub request_id: String,
    pub moment: HookMoment,
    /// The id of the tool call.
    pub call: String,
    /// The file the tool writes. `None` for a tool that does not name it, like Bash.
    pub file: Option<PathBuf>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HookMoment {
    Before,
    After,
}

/// The ids Tower gives its hooks. Claude Code names them when it calls.
const HOOK_BEFORE: &str = "tower-before-write";
const HOOK_AFTER: &str = "tower-after-write";
/// The tools that change files.
const WRITING_TOOLS: &str = "Edit|Write|MultiEdit|NotebookEdit|Bash";
/// How long Claude Code waits for Tower, in seconds. Tower answers at once; if it does not,
/// the tool does not run (seen 2026-12-23).
const HOOK_PATIENCE: u32 = 30;

/// The first line for a new process: asks Claude Code to say when a tool that writes is about
/// to run and when it is done. This is in no settings of the user's.
///
/// Seen 2026-12-23, version 2.1.357: with this line there are suggestions for the next
/// message only if it asks for them, whatever the arguments say.
pub fn hello_line() -> String {
    let hook = |id: &str| {
        serde_json::json!([{
            "matcher": WRITING_TOOLS,
            "hookCallbackIds": [id],
            "timeout": HOOK_PATIENCE,
        }])
    };

    serde_json::json!({
        "type": "control_request",
        "request_id": "tower-hello",
        "request": {
            "subtype": "initialize",
            "promptSuggestions": true,
            "hooks": {
                "PreToolUse": hook(HOOK_BEFORE),
                "PostToolUse": hook(HOOK_AFTER),
                "PostToolUseFailure": hook(HOOK_AFTER),
            },
        },
    })
    .to_string()
}

/// The call of a hook in the line, if it is one.
pub fn hook(line: &str) -> Option<Hook> {
    // Most lines are none; they are not read twice for that.
    if !line.contains("hook_callback") {
        return None;
    }
    let entry: Value = serde_json::from_str(line).ok()?;
    let request = &entry["request"];
    if entry["type"] != "control_request" || request["subtype"] != "hook_callback" {
        return None;
    }

    let input = &request["input"];
    let file = ["file_path", "notebook_path"]
        .iter()
        .find_map(|name| input["tool_input"][*name].as_str())
        .map(|file| Path::new(input["cwd"].as_str().unwrap_or_default()).join(file));
    Some(Hook {
        request_id: entry["request_id"].as_str()?.to_string(),
        moment: if request["callback_id"] == HOOK_BEFORE {
            HookMoment::Before
        } else {
            HookMoment::After
        },
        call: request["tool_use_id"]
            .as_str()
            .or_else(|| input["tool_use_id"].as_str())
            .unwrap_or_default()
            .to_string(),
        file,
    })
}

/// The line that lets Claude Code go on after a hook.
pub fn hook_answer_line(request_id: &str) -> String {
    response_line(request_id, &serde_json::json!({}))
}

/// The events of one line. Most lines have none or one.
pub fn parse(line: &str) -> Vec<StreamEvent> {
    serde_json::from_str::<Value>(line).map_or_else(|_| Vec::new(), |entry| events_of(&entry))
}

/// The events of a line that is read already.
pub fn events_of(entry: &Value) -> Vec<StreamEvent> {
    // What a subagent does belongs to the tool call that started it, not to the
    // conversation: neither its text nor its tools, and its model is not the session's.
    if let Some(agent) = entry["parent_tool_use_id"].as_str() {
        return of_subagent(agent, entry);
    }

    // A line that is marked as a subagent's without saying whose is dropped.
    if entry["isSidechain"] == true {
        return Vec::new();
    }

    // The details come first: at the end of a turn they are known before the turn is over.
    let details = session_details::of_line(entry).map(StreamEvent::Details);
    let commands = slash_commands::of_init(entry).map(StreamEvent::Commands);
    let started = started(entry);
    let events: Vec<StreamEvent> = match entry["type"].as_str() {
        Some("stream_event") => text_delta(&entry["event"])
            .or_else(|| written(&entry["event"]))
            .into_iter()
            .collect(),
        Some("assistant") => blocks(entry).filter_map(assistant_block).collect(),
        Some("user") => blocks(entry)
            .filter_map(tool_result)
            .chain(files_changed(entry))
            .chain(agent_tokens_of_result(entry))
            .chain(compact_summary(entry))
            .chain(workflow::launched(entry).map(StreamEvent::Workflow))
            .collect(),
        Some("result") => vec![turn_ended(entry)],
        Some("prompt_suggestion") => suggestion(entry).into_iter().collect(),
        Some("system") if entry["subtype"] == "compact_boundary" => vec![StreamEvent::Compacted],
        Some("system") => workflow::report_of_task_line(entry)
            .map(StreamEvent::Workflow)
            .into_iter()
            .chain(task(entry))
            .chain(agent_tokens_of_task(entry))
            .collect(),
        Some("control_request") => request(entry).into_iter().collect(),
        Some("control_response") => mode_refused(&entry["response"]).into_iter().collect(),
        Some("rate_limit_event") => usage::report(entry)
            .map(StreamEvent::Usage)
            .into_iter()
            .collect(),
        Some("conversation_reset") => vec![StreamEvent::ConversationReset],
        _ => Vec::new(),
    };

    started
        .into_iter()
        .chain(commands)
        .chain(details)
        .chain(events)
        .collect()
}

/// The id of the conversation an `init` line names.
fn started(entry: &Value) -> Option<StreamEvent> {
    if entry["type"] != "system" || entry["subtype"] != "init" {
        return None;
    }
    let session_id = entry["session_id"].as_str()?;

    Some(StreamEvent::Started {
        session_id: session_id.to_string(),
    })
}

/// The next message Claude Code suggests. A blank one is none.
fn suggestion(entry: &Value) -> Option<StreamEvent> {
    let text = entry["suggestion"].as_str()?.trim();
    if text.is_empty() {
        return None;
    }

    Some(StreamEvent::Suggestion(text.to_string()))
}

/// What a line says about work that runs beside the turn.
fn task(entry: &Value) -> Option<StreamEvent> {
    let id = entry["task_id"].as_str()?.to_string();

    match entry["subtype"].as_str()? {
        "task_started" => Some(StreamEvent::TaskStarted(BackgroundTask {
            id,
            description: entry["description"]
                .as_str()
                .unwrap_or_default()
                .to_string(),
            kind: entry["task_type"].as_str().unwrap_or_default().to_string(),
            // A workflow runs in the background, whether the line says so or not (seen
            // 2026-12-17: it does not).
            backgrounded: entry["is_backgrounded"] == true
                || entry["task_type"] == workflow::WORKFLOW_TASK,
            tool_use_id: entry["tool_use_id"].as_str().map(str::to_string),
        })),
        "task_updated" => {
            let patch = &entry["patch"];
            Some(StreamEvent::TaskChanged {
                id,
                backgrounded: patch["is_backgrounded"].as_bool(),
                ended: patch["status"]
                    .as_str()
                    .is_some_and(|status| status != "running" && status != "pending"),
            })
        }
        "task_notification" => Some(StreamEvent::TaskChanged {
            id,
            backgrounded: None,
            ended: true,
        }),
        _ => None,
    }
}

/// One piece of work that runs beside the turn of a session.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BackgroundTask {
    pub id: String,
    /// What it does, in Claude's words.
    pub description: String,
    /// What it is, as Claude Code names it, e.g. `local_agent` or `local_bash`.
    pub kind: String,
    /// It runs in the background: the turn does not wait for it.
    pub backgrounded: bool,
    /// The tool call that started it, if Claude Code names it.
    pub tool_use_id: Option<String>,
}

/// The events of a line of a subagent's own transcript, for the tool call that started it.
pub fn parse_of_subagent(agent: &str, line: &str) -> Vec<StreamEvent> {
    let Ok(entry) = serde_json::from_str::<Value>(line) else {
        return Vec::new();
    };
    // A request in a transcript is long answered.
    if entry["type"] == "control_request" {
        return Vec::new();
    }

    of_subagent(agent, &entry)
}

/// The events of a line a subagent wrote. Requests still go to the user as they are.
fn of_subagent(agent: &str, entry: &Value) -> Vec<StreamEvent> {
    let events: Vec<StreamEvent> = match entry["type"].as_str() {
        Some("assistant") => blocks(entry).filter_map(assistant_block).collect(),
        Some("user") => blocks(entry).filter_map(tool_result).collect(),
        Some("control_request") => return request(entry).into_iter().collect(),
        _ => Vec::new(),
    };

    events
        .into_iter()
        .map(|event| StreamEvent::Subagent {
            agent: agent.to_string(),
            event: Box::new(event),
        })
        .collect()
}

fn blocks(entry: &Value) -> impl Iterator<Item = &Value> {
    entry["message"]["content"].as_array().into_iter().flatten()
}

fn text_delta(event: &Value) -> Option<StreamEvent> {
    if event["type"] != "content_block_delta" || event["delta"]["type"] != "text_delta" {
        return None;
    }

    let text = event["delta"]["text"]
        .as_str()
        .filter(|text| !text.is_empty())?;
    Some(StreamEvent::TextDelta(text.to_string()))
}

/// How many tokens the model wrote for the answer that just ended.
fn written(event: &Value) -> Option<StreamEvent> {
    if event["type"] != "message_delta" {
        return None;
    }

    let tokens = event["usage"]["output_tokens"].as_u64()?;
    Some(StreamEvent::Written {
        tokens: u32::try_from(tokens).unwrap_or(u32::MAX),
    })
}

fn assistant_block(block: &Value) -> Option<StreamEvent> {
    match block["type"].as_str()? {
        "text" => {
            let text = block["text"]
                .as_str()
                .filter(|text| !text.trim().is_empty())?;
            Some(StreamEvent::Text(text.to_string()))
        }
        "tool_use" => Some(StreamEvent::ToolUse {
            id: block["id"].as_str()?.to_string(),
            name: block["name"].as_str()?.to_string(),
            input: block["input"].clone(),
        }),
        _ => None,
    }
}

fn tool_result(block: &Value) -> Option<StreamEvent> {
    if block["type"] != "tool_result" {
        return None;
    }

    Some(StreamEvent::ToolResult {
        id: block["tool_use_id"].as_str()?.to_string(),
        failed: block["is_error"] == true,
    })
}

/// What the Bash command changed whose result the line brings. The stream and the transcript
/// name that part of the line differently.
fn files_changed(entry: &Value) -> Option<StreamEvent> {
    let changes = ["tool_use_result", "toolUseResult"]
        .iter()
        .find_map(|name| bash_changes::of_result(&entry[*name]))?;
    let id = blocks(entry).find_map(|block| block["tool_use_id"].as_str())?;

    Some(StreamEvent::FilesChanged {
        id: id.to_string(),
        changes,
    })
}

/// The tokens a subagent used in all, from the result of its call. The stream and the
/// transcript name that part of the line differently (seen 2026-12-19 in the transcript:
/// `toolUseResult.totalTokens`).
fn agent_tokens_of_result(entry: &Value) -> Option<StreamEvent> {
    let tokens = ["tool_use_result", "toolUseResult"]
        .iter()
        .find_map(|name| entry[*name]["totalTokens"].as_u64())?;
    let id = blocks(entry).find_map(|block| block["tool_use_id"].as_str())?;

    Some(StreamEvent::AgentTokens {
        id: id.to_string(),
        tokens: u32::try_from(tokens).unwrap_or(u32::MAX),
    })
}

/// The tokens a subagent used so far, from a line about its task. A workflow says the same
/// about itself; it has its own sums.
fn agent_tokens_of_task(entry: &Value) -> Option<StreamEvent> {
    if !matches!(
        entry["subtype"].as_str(),
        Some("task_progress" | "task_notification")
    ) || entry.get("workflow_progress").is_some()
        || entry.get("workflow_progress_omitted").is_some()
    {
        return None;
    }
    let tokens = entry["usage"]["total_tokens"].as_u64()?;

    Some(StreamEvent::AgentTokens {
        id: entry["tool_use_id"].as_str()?.to_string(),
        tokens: u32::try_from(tokens).unwrap_or(u32::MAX),
    })
}

/// The text Claude Code inserted as a message of the user after it compacted the conversation.
/// The transcript names it as such, the stream only says that the user did not write it (seen
/// 2026-12-16, version 2.1.347).
fn compact_summary(entry: &Value) -> Option<StreamEvent> {
    if entry["isCompactSummary"] != true && entry["isSynthetic"] != true {
        return None;
    }
    let text = entry["message"]["content"].as_str()?.trim();

    (!text.is_empty()).then(|| StreamEvent::CompactSummary(text.to_string()))
}

fn request(entry: &Value) -> Option<StreamEvent> {
    if entry["request"]["subtype"] != "can_use_tool" {
        return None;
    }

    Some(StreamEvent::Request {
        request_id: entry["request_id"].as_str()?.to_string(),
        tool: entry["request"]["tool_name"].as_str()?.to_string(),
        input: entry["request"]["input"].clone(),
    })
}

/// The line that answers a request with "go on". `input` is what the tool then gets: its
/// original input, or for a question the input with the answers added.
pub fn allow_line(request_id: &str, input: &Value) -> String {
    response_line(
        request_id,
        &serde_json::json!({"behavior": "allow", "updatedInput": input}),
    )
}

/// The line that asks Claude Code to stop the turn that is running. Its subagents stop
/// with it.
pub fn interrupt_line(request_id: &str) -> String {
    serde_json::json!({
        "type": "control_request",
        "request_id": request_id,
        "request": {"subtype": "interrupt"},
    })
    .to_string()
}

/// What begins the id of Tower's request to change the permission mode. The name of the
/// mode follows, so the answer says which change it is about.
const MODE_REQUEST: &str = "tower-mode-";

/// The line that asks Claude Code to change the permission mode of the running process.
/// Seen 2026-12-06: it answers with a `control_response`, and after a change a
/// `system`/`status` line names the new mode.
pub fn permission_mode_line(mode: PermissionMode) -> String {
    serde_json::json!({
        "type": "control_request",
        "request_id": format!("{MODE_REQUEST}{}", mode.name()),
        "request": {"subtype": "set_permission_mode", "mode": mode.name()},
    })
    .to_string()
}

/// Claude Code's answer to Tower's request to change the permission mode, if it says no.
fn mode_refused(response: &Value) -> Option<StreamEvent> {
    if response["subtype"] != "error" {
        return None;
    }
    let name = response["request_id"]
        .as_str()?
        .strip_prefix(MODE_REQUEST)?;

    Some(StreamEvent::ModeRefused {
        mode: PermissionMode::from_name(name)?,
        reason: response["error"].as_str().unwrap_or_default().to_string(),
    })
}

/// The line that asks Claude Code to stop one piece of work that runs beside the turn: a
/// subagent or a shell. The turn and all other work go on.
///
/// Seen 2026-12-06: the work ends with `task_updated` (`status: killed`) and a
/// `task_notification` (`status: stopped`). The answer to the request says `success` even
/// for a task that is unknown or over, so it tells nothing.
pub fn stop_task_line(request_id: &str, task_id: &str) -> String {
    serde_json::json!({
        "type": "control_request",
        "request_id": request_id,
        "request": {"subtype": "stop_task", "task_id": task_id},
    })
    .to_string()
}

/// The line that answers a request with "do not".
pub fn deny_line(request_id: &str, message: &str) -> String {
    response_line(
        request_id,
        &serde_json::json!({"behavior": "deny", "message": message}),
    )
}

fn response_line(request_id: &str, response: &Value) -> String {
    serde_json::json!({
        "type": "control_response",
        "response": {"subtype": "success", "request_id": request_id, "response": response},
    })
    .to_string()
}

fn turn_ended(entry: &Value) -> StreamEvent {
    // Seen 2026-12-06: after an interrupt the result says `aborted_streaming`.
    if entry["terminal_reason"]
        .as_str()
        .is_some_and(|reason| reason.starts_with("aborted"))
    {
        return StreamEvent::TurnStopped;
    }

    let failed = entry["is_error"] == true;

    StreamEvent::TurnEnded {
        error: failed.then(|| failure_reason(entry)),
    }
}

/// Why a turn failed. A result of another kind than `success` names it in `errors`; its
/// `result`, if any, is not the reason. Otherwise `result` holds the text of the last answer,
/// which is what Claude Code wrote in place of an answer when a request to the API failed.
fn failure_reason(entry: &Value) -> String {
    let subtype = entry["subtype"].as_str();
    if let Some(subtype) = subtype.filter(|subtype| *subtype != "success") {
        let errors: Vec<&str> = entry["errors"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .filter(|error| !error.trim().is_empty())
            .collect();
        return if errors.is_empty() {
            subtype.to_string()
        } else {
            errors.join("\n")
        };
    }

    entry["result"].as_str().unwrap_or("error").to_string()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_hook_names_the_call_and_the_file_that_is_written() {
        let line = serde_json::json!({
            "type": "control_request", "request_id": "h1",
            "request": {"subtype": "hook_callback", "callback_id": HOOK_BEFORE,
                "tool_use_id": "t1", "input": {"cwd": "/work", "tool_name": "Edit",
                "tool_input": {"file_path": "src/a.php"}}}
        });

        let hook = hook(&line.to_string()).unwrap();

        assert_eq!(hook.moment, HookMoment::Before);
        assert_eq!(hook.call, "t1");
        assert_eq!(hook.file, Some(PathBuf::from("/work/src/a.php")));
    }

    #[test]
    fn a_hook_of_bash_names_no_file_and_other_requests_are_no_hooks() {
        let bash = r#"{"type":"control_request","request_id":"h1","request":{"subtype":"hook_callback","callback_id":"tower-after-write","tool_use_id":"t1","input":{"tool_name":"Bash","tool_input":{"command":"ls"}}}}"#;
        let request = r#"{"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"grep hook_callback"}}}"#;

        assert_eq!(hook(bash).unwrap().file, None);
        assert_eq!(hook(bash).unwrap().moment, HookMoment::After);
        assert_eq!(hook(request), None);
    }

    #[test]
    fn the_first_line_asks_for_the_hooks_and_keeps_the_suggestions() {
        let hello: Value = serde_json::from_str(&hello_line()).unwrap();

        let request = &hello["request"];
        assert_eq!(request["subtype"], "initialize");
        assert_eq!(request["promptSuggestions"], true);
        assert_eq!(
            request["hooks"]["PreToolUse"][0]["hookCallbackIds"][0],
            HOOK_BEFORE
        );
        assert_eq!(request["hooks"]["PostToolUseFailure"][0]["timeout"], 30);
    }

    #[test]
    fn the_end_of_a_turn_gives_the_details_before_it_ends_the_turn() {
        let line = r#"{"type":"result","subtype":"success","is_error":false,"total_cost_usd":0.5}"#;

        let events = parse(line);

        assert!(matches!(events[0], StreamEvent::Details(_)));
        assert_eq!(events[1], StreamEvent::TurnEnded { error: None });
    }

    #[test]
    fn a_failed_result_that_is_no_success_names_its_errors_not_the_last_answer() {
        let line = json!({"type": "result", "subtype": "error_during_execution", "is_error": true,
            "result": "Here is the plan.", "errors": ["Stop hook failed", ""]})
        .to_string();

        assert_eq!(
            parse(&line).last(),
            Some(&StreamEvent::TurnEnded {
                error: Some("Stop hook failed".to_string())
            })
        );
    }

    #[test]
    fn a_failed_success_names_what_claude_code_wrote_in_place_of_an_answer() {
        let line = json!({"type": "result", "subtype": "success", "is_error": true,
            "result": "You've hit your limit"})
        .to_string();

        assert_eq!(
            parse(&line).last(),
            Some(&StreamEvent::TurnEnded {
                error: Some("You've hit your limit".to_string())
            })
        );
    }

    #[test]
    fn a_result_names_the_changed_files_in_the_stream_and_in_the_transcript() {
        for name in ["tool_use_result", "toolUseResult"] {
            let mut line = json!({"type": "user", "message": {"content": [
                {"type": "tool_result", "tool_use_id": "t1", "content": "", "is_error": false},
            ]}});
            line[name] = json!({"bashEditDiff": {
                "files": [], "moreFiles": 1, "changedFiles": ["/work/a.png"],
            }});

            let events = parse(&line.to_string());

            assert!(matches!(&events[0], StreamEvent::ToolResult { id, .. } if id == "t1"));
            assert!(
                matches!(&events[1], StreamEvent::FilesChanged { id, changes }
                    if id == "t1" && changes.files[0].path == "/work/a.png")
            );
        }
    }

    #[test]
    fn asks_claude_code_to_change_the_permission_mode() {
        let line: Value =
            serde_json::from_str(&permission_mode_line(PermissionMode::AcceptEdits)).unwrap();

        assert_eq!(
            line,
            json!({"type": "control_request", "request_id": "tower-mode-acceptEdits",
                "request": {"subtype": "set_permission_mode", "mode": "acceptEdits"}})
        );
    }

    #[test]
    fn reads_that_claude_code_refused_a_permission_mode() {
        // As seen 2026-12-06 with Claude Code 2.1.337.
        let line = r#"{"type":"control_response","response":{"subtype":"error","request_id":"tower-mode-auto","error":"Cannot set permission mode to auto: auto mode unavailable for this model","error_code":"x"}}"#;

        assert_eq!(
            parse(line),
            [StreamEvent::ModeRefused {
                mode: PermissionMode::Auto,
                reason: "Cannot set permission mode to auto: auto mode unavailable for this model"
                    .to_string(),
            }]
        );
    }

    #[test]
    fn a_changed_permission_mode_and_other_answers_to_requests_refuse_nothing() {
        let changed = r#"{"type":"control_response","response":{"subtype":"success","request_id":"tower-mode-plan","response":{"mode":"plan"}}}"#;
        let stop_failed = r#"{"type":"control_response","response":{"subtype":"error","request_id":"tower-stop","error":"nothing to stop"}}"#;

        assert_eq!(parse(changed), []);
        assert_eq!(parse(stop_failed), []);
    }

    #[test]
    fn reads_the_permission_mode_a_status_line_names() {
        let line = r#"{"type":"system","subtype":"status","status":null,"permissionMode":"plan"}"#;

        assert_eq!(
            parse(line),
            [StreamEvent::Details(SessionDetails {
                permission_mode: Some(PermissionMode::Plan),
                ..SessionDetails::default()
            })]
        );
    }

    #[test]
    fn reads_a_piece_of_text_that_is_being_written() {
        let line = r#"{"type":"stream_event","event":{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"In datei"}}}"#;

        assert_eq!(
            parse(line),
            [StreamEvent::TextDelta("In datei".to_string())]
        );
    }

    #[test]
    fn ignores_pieces_that_are_no_text() {
        for delta in ["thinking_delta", "input_json_delta", "signature_delta"] {
            let line = json!({"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": delta, "text": "x"}}});

            assert_eq!(parse(&line.to_string()), []);
        }
        assert_eq!(
            parse(r#"{"type":"stream_event","event":{"type":"message_start"}}"#),
            []
        );
    }

    #[test]
    fn reads_the_finished_text_and_the_tool_calls_of_an_answer() {
        let line = json!({"type": "assistant", "message": {"content": [
            {"type": "thinking", "thinking": ""},
            {"type": "text", "text": "Done."},
            {"type": "tool_use", "id": "t1", "name": "Read", "input": {"file_path": "/a"}},
        ]}});

        assert_eq!(
            parse(&line.to_string()),
            [
                StreamEvent::Text("Done.".to_string()),
                StreamEvent::ToolUse {
                    id: "t1".to_string(),
                    name: "Read".to_string(),
                    input: json!({"file_path": "/a"}),
                },
            ]
        );
    }

    #[test]
    fn reads_how_a_tool_call_came_back() {
        let line = json!({"type": "user", "message": {"content": [
            {"type": "tool_result", "tool_use_id": "t1", "content": "ok"},
            {"type": "tool_result", "tool_use_id": "t2", "content": "no", "is_error": true},
        ]}});

        assert_eq!(
            parse(&line.to_string()),
            [
                StreamEvent::ToolResult {
                    id: "t1".to_string(),
                    failed: false
                },
                StreamEvent::ToolResult {
                    id: "t2".to_string(),
                    failed: true
                },
            ]
        );
    }

    #[test]
    fn a_message_of_the_user_as_plain_text_has_no_events() {
        assert_eq!(
            parse(r#"{"type":"user","message":{"content":"hello"}}"#),
            []
        );
    }

    #[test]
    fn reads_the_end_of_a_turn() {
        let good = r#"{"type":"result","subtype":"success","is_error":false,"result":"Done."}"#;
        let bad = r#"{"type":"result","subtype":"error_during_execution","is_error":true}"#;
        let worded =
            r#"{"type":"result","subtype":"success","is_error":true,"result":"Limit reached"}"#;

        assert_eq!(parse(good), [StreamEvent::TurnEnded { error: None }]);
        assert_eq!(
            parse(bad),
            [StreamEvent::TurnEnded {
                error: Some("error_during_execution".to_string())
            }]
        );
        assert_eq!(
            parse(worded),
            [StreamEvent::TurnEnded {
                error: Some("Limit reached".to_string())
            }]
        );
    }

    #[test]
    fn reads_a_request_for_a_permission() {
        let line = json!({"type": "control_request", "request_id": "r1", "request": {
            "subtype": "can_use_tool", "tool_name": "Write", "input": {"file_path": "/a"},
            "tool_use_id": "t1", "permission_suggestions": [],
        }});

        assert_eq!(
            parse(&line.to_string()),
            [StreamEvent::Request {
                request_id: "r1".to_string(),
                tool: "Write".to_string(),
                input: json!({"file_path": "/a"}),
            }]
        );
    }

    #[test]
    fn a_request_of_another_kind_has_no_events() {
        let line =
            r#"{"type":"control_request","request_id":"r1","request":{"subtype":"something_new"}}"#;

        assert_eq!(parse(line), []);
    }

    #[test]
    fn writes_the_answers_to_a_request() {
        let allowed: Value = serde_json::from_str(&allow_line("r1", &json!({"a": 1}))).unwrap();
        let denied: Value = serde_json::from_str(&deny_line("r2", "no")).unwrap();

        assert_eq!(
            allowed,
            json!({"type": "control_response", "response": {"subtype": "success", "request_id": "r1",
                "response": {"behavior": "allow", "updatedInput": {"a": 1}}}})
        );
        assert_eq!(
            denied,
            json!({"type": "control_response", "response": {"subtype": "success", "request_id": "r2",
                "response": {"behavior": "deny", "message": "no"}}})
        );
    }

    #[test]
    fn a_line_of_a_subagent_that_does_not_say_whose_has_no_events() {
        let in_transcript = r#"{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"text","text":"x"}]}}"#;

        assert_eq!(parse(in_transcript), []);
    }

    #[test]
    fn the_summary_of_a_compacted_conversation_is_read_from_stream_and_transcript() {
        for mark in ["isSynthetic", "isCompactSummary"] {
            let line = format!(
                r#"{{"type":"user","{mark}":true,"message":{{"role":"user","content":"What was said"}}}}"#
            );

            assert_eq!(
                parse(&line),
                [StreamEvent::CompactSummary("What was said".to_string())]
            );
        }

        let own = r#"{"type":"user","message":{"role":"user","content":"What was said"}}"#;
        assert_eq!(parse(own), []);
    }

    #[test]
    fn a_compacted_conversation_gives_its_new_size_and_says_so() {
        let line = r#"{"type":"system","subtype":"compact_boundary","compact_metadata":{"pre_tokens":35745,"post_tokens":11418}}"#;

        let events = parse(line);

        let [StreamEvent::Details(details), StreamEvent::Compacted] = events.as_slice() else {
            panic!("expected details and the notice, got {events:?}");
        };
        assert_eq!(details.context_tokens, Some(11_418));
    }

    #[test]
    fn what_a_subagent_does_belongs_to_the_tool_call_that_started_it() {
        let tool = json!({"type": "assistant", "parent_tool_use_id": "agent-1", "message": {
            "model": "claude-haiku-5-5", "usage": {"input_tokens": 5, "output_tokens": 1},
            "content": [{"type": "tool_use", "id": "t9", "name": "Bash", "input": {"command": "ls"}}]}});
        let delta = json!({"type": "stream_event", "parent_tool_use_id": "agent-1",
            "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "x"}}});

        let events = parse(&tool.to_string());

        assert_eq!(
            events,
            [StreamEvent::Subagent {
                agent: "agent-1".to_string(),
                event: Box::new(StreamEvent::ToolUse {
                    id: "t9".to_string(),
                    name: "Bash".to_string(),
                    input: json!({"command": "ls"}),
                }),
            }]
        );
        assert_eq!(parse(&delta.to_string()), []);
    }

    #[test]
    fn a_request_of_a_subagent_still_goes_to_the_user() {
        let line = json!({"type": "control_request", "parent_tool_use_id": "agent-1",
            "request_id": "r1", "request": {"subtype": "can_use_tool", "tool_name": "Bash", "input": {}}});

        let events = parse(&line.to_string());

        assert!(matches!(events[0], StreamEvent::Request { .. }));
    }

    #[test]
    fn reads_the_tokens_of_a_subagent_from_its_task_and_from_its_result() {
        let progress = json!({"type": "system", "subtype": "task_progress", "task_id": "a1",
            "tool_use_id": "t1", "usage": {"total_tokens": 1234, "tool_uses": 3, "duration_ms": 9}});
        let streamed = json!({"type": "user", "tool_use_result": {"totalTokens": 5000},
            "message": {"content": [{"type": "tool_result", "tool_use_id": "t1", "content": "ok"}]}});
        let transcript = json!({"type": "user", "toolUseResult": {"totalTokens": 6000},
            "message": {"content": [{"type": "tool_result", "tool_use_id": "t2", "content": "ok"}]}});

        let tokens = |line: &Value| {
            parse(&line.to_string())
                .into_iter()
                .find_map(|event| match event {
                    StreamEvent::AgentTokens { id, tokens } => Some((id, tokens)),
                    _ => None,
                })
        };

        assert_eq!(tokens(&progress), Some(("t1".to_string(), 1234)));
        assert_eq!(tokens(&streamed), Some(("t1".to_string(), 5000)));
        assert_eq!(tokens(&transcript), Some(("t2".to_string(), 6000)));
    }

    #[test]
    fn the_sums_of_a_workflow_are_no_tokens_of_a_subagent() {
        let line = json!({"type": "system", "subtype": "task_progress", "task_id": "w7",
            "tool_use_id": "t1", "usage": {"total_tokens": 5}, "workflow_progress": []});

        assert!(
            !parse(&line.to_string())
                .iter()
                .any(|event| matches!(event, StreamEvent::AgentTokens { .. }))
        );
    }

    #[test]
    fn reads_the_message_claude_code_suggests_next() {
        let line = r#"{"type":"prompt_suggestion","suggestion":" Nimm Weg 1 ","uuid":"u1","session_id":"s1"}"#;

        assert_eq!(
            parse(line),
            vec![StreamEvent::Suggestion("Nimm Weg 1".to_string())]
        );
    }

    #[test]
    fn a_blank_suggestion_is_none() {
        let line = r#"{"type":"prompt_suggestion","suggestion":"  "}"#;

        assert_eq!(parse(line), Vec::new());
    }

    #[test]
    fn a_turn_the_user_stopped_is_not_a_failed_one() {
        let line = json!({"type": "result", "subtype": "error_during_execution", "is_error": true,
            "terminal_reason": "aborted_streaming"});

        assert_eq!(parse(&line.to_string()), [StreamEvent::TurnStopped]);
    }

    #[test]
    fn work_beside_the_turn_is_reported_when_it_starts_changes_and_ends() {
        let started = json!({"type": "system", "subtype": "task_started", "task_id": "a1",
            "tool_use_id": "t1",
            "description": "Run the tests", "task_type": "local_bash", "is_backgrounded": true});
        let updated = json!({"type": "system", "subtype": "task_updated", "task_id": "a1",
            "patch": {"status": "completed"}});
        let notified = json!({"type": "system", "subtype": "task_notification", "task_id": "a1"});

        assert_eq!(
            parse(&started.to_string()),
            [StreamEvent::TaskStarted(BackgroundTask {
                id: "a1".to_string(),
                description: "Run the tests".to_string(),
                kind: "local_bash".to_string(),
                backgrounded: true,
                tool_use_id: Some("t1".to_string()),
            })]
        );
        for line in [updated, notified] {
            assert_eq!(
                parse(&line.to_string()),
                [StreamEvent::TaskChanged {
                    id: "a1".to_string(),
                    backgrounded: None,
                    ended: true
                }]
            );
        }
    }

    #[test]
    fn a_workflow_runs_in_the_background_and_reports_its_state_until_its_end() {
        let started = json!({"type": "system", "subtype": "task_started", "task_id": "w7",
            "tool_use_id": "t1", "description": "Zwei Probe-Agenten", "task_type": "local_workflow",
            "workflow_name": "probe", "prompt": "export const meta = { name: 'probe' }"});
        let notified = json!({"type": "system", "subtype": "task_notification", "task_id": "w7",
            "tool_use_id": "t1", "status": "completed", "workflow_progress": []});

        let start = parse(&started.to_string());
        let end = parse(&notified.to_string());

        let [
            StreamEvent::Workflow(report),
            StreamEvent::TaskStarted(task),
        ] = start.as_slice()
        else {
            panic!("expected the workflow and its task, got {start:?}");
        };
        assert_eq!(report.name.as_deref(), Some("probe"));
        assert!(task.backgrounded);
        let [
            StreamEvent::Workflow(report),
            StreamEvent::TaskChanged { ended: true, .. },
        ] = end.as_slice()
        else {
            panic!("expected the end of the workflow, got {end:?}");
        };
        assert_eq!(
            report.status,
            Some(crate::workflow::WorkflowStatus::Completed)
        );
    }

    #[test]
    fn work_that_was_stopped_is_over() {
        // Seen 2026-12-06 after a `stop_task` request.
        let killed = json!({"type": "system", "subtype": "task_updated", "task_id": "a1",
            "patch": {"status": "killed", "end_time": 1}});
        let stopped = json!({"type": "system", "subtype": "task_notification", "task_id": "a1",
            "tool_use_id": "t1", "status": "stopped", "summary": "Run the tests"});

        for line in [killed, stopped] {
            assert_eq!(
                parse(&line.to_string()),
                [StreamEvent::TaskChanged {
                    id: "a1".to_string(),
                    backgrounded: None,
                    ended: true
                }]
            );
        }
    }

    #[test]
    fn asks_claude_code_to_stop_one_piece_of_work() {
        let line: Value = serde_json::from_str(&stop_task_line("r1", "a1")).unwrap();

        assert_eq!(
            line,
            json!({"type": "control_request", "request_id": "r1",
                "request": {"subtype": "stop_task", "task_id": "a1"}})
        );
    }

    #[test]
    fn the_answer_to_a_request_to_stop_work_has_no_events() {
        let line = r#"{"type":"control_response","response":{"subtype":"success","request_id":"tower-stop-task","response":{}}}"#;

        assert_eq!(parse(line), []);
    }

    #[test]
    fn the_start_of_a_process_names_its_commands() {
        let line = r#"{"type":"system","subtype":"init","slash_commands":["compact"],"skills":[]}"#;

        let events = parse(line);

        let [StreamEvent::Commands(named)] = events.as_slice() else {
            panic!("expected the commands, got {events:?}");
        };
        assert_eq!(named.names, ["compact"]);
    }

    #[test]
    fn an_init_line_names_the_conversation_first() {
        let line = r#"{"type":"system","subtype":"init","session_id":"s2","slash_commands":[],"skills":[]}"#;

        let events = parse(line);

        assert_eq!(
            events.first(),
            Some(&StreamEvent::Started {
                session_id: "s2".to_string()
            })
        );
    }

    #[test]
    fn clear_resets_the_conversation() {
        let line = r#"{"type":"conversation_reset","new_conversation_id":"c9","trigger":"clear","session_id":"s1"}"#;

        assert_eq!(parse(line), [StreamEvent::ConversationReset]);
    }

    #[test]
    fn other_lines_have_no_events() {
        assert_eq!(parse(""), []);
        assert_eq!(parse("not json"), []);
        assert_eq!(parse(r#"{"type":"system","subtype":"status"}"#), []);
        assert_eq!(parse(r#"{"type":"rate_limit_event"}"#), []);
        assert_eq!(parse(r#"{"type":"something-new"}"#), []);
    }

    #[test]
    fn the_end_of_an_answer_says_how_many_tokens_were_written() {
        let line = r#"{"type":"stream_event","event":{"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"input_tokens":2,"output_tokens":340}}}"#;

        assert_eq!(parse(line), [StreamEvent::Written { tokens: 340 }]);
    }

    #[test]
    fn what_a_subagent_wrote_is_not_counted_for_the_turn() {
        let line = r#"{"type":"stream_event","parent_tool_use_id":"agent-1","event":{"type":"message_delta","usage":{"output_tokens":340}}}"#;

        assert!(
            !parse(line)
                .iter()
                .any(|event| matches!(event, StreamEvent::Written { .. }))
        );
    }
}
