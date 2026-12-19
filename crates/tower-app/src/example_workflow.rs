//! The example workflow the UI shows without a core (spec 0032): seven agents in two phases,
//! once at work and once at its end. Its lines are played through the core like those of a
//! real Claude Code.

use std::collections::BTreeMap;
use std::path::Path;

use serde::Serialize;
use serde_json::{Value, json};
use tower_core::claude_stream::{self, BackgroundTask, StreamEvent};
use tower_core::conversation::{Conversation, Entry, Step};
use tower_core::file_system::MemoryFileSystem;
use tower_core::resume::{ToolCall, tool_call};
use tower_core::workflow;

/// The call of the running workflow, and that of the one that is over.
const RUNNING_CALL: &str = "workflow-laeuft";
const FINISHED_CALL: &str = "workflow-fertig";

const TASK: &str = "w7qjq0pej";

const TRANSCRIPT_DIR: &str = "/home/beispiel/.claude/projects/-home-beispiel-Projekte-claude-code-tower/beispiel-1/subagents/workflows/wf_b19f5502-c16";

/// 2026-12-06 13:00 UTC, in milliseconds.
const START_MS: u64 = 1_796_562_000_000;

const SCRIPT: &str = "export const meta = {\n  name: 'spec-umsetzung-nachtragen',\n  description: 'Je Spec den Code prüfen und „Stand der Umsetzung“ schreiben',\n  phases: [{ title: 'Prüfen' }, { title: 'Abgleichen' }],\n}\n\nphase('Prüfen')\nconst berichte = await Promise.all(specs.map((spec) => agent(`Prüfe ${spec} gegen den Code`, { label: spec, phase: 'Prüfen' })))\nphase('Abgleichen')\nreturn await Promise.all([\n  agent('Gleiche die Berichte ab', { label: 'Berichte abgleichen', phase: 'Abgleichen' }),\n  agent('Prüfe den Changelog', { label: 'Changelog prüfen', phase: 'Abgleichen' }),\n  agent('Trage den Stand in den Index ein', { label: 'Index der Specs', phase: 'Abgleichen' }),\n])";

/// Label, phase, id, tool calls, seconds of work, the last tool and its main thing. An agent
/// without seconds still works.
type Agent = (
    &'static str,
    u32,
    &'static str,
    u32,
    Option<u64>,
    &'static str,
    &'static str,
);

const AGENTS: [Agent; 7] = [
    (
        "0018-schriftgroesse.md",
        1,
        "a18",
        4,
        Some(48),
        "SubagentHandback",
        "Stand ergänzt",
    ),
    (
        "0019-ansichten-der-session.md",
        1,
        "a19",
        6,
        Some(71),
        "SubagentHandback",
        "Stand ergänzt",
    ),
    (
        "0020-plugin-updates.md",
        1,
        "a20",
        3,
        Some(39),
        "SubagentHandback",
        "Stand ergänzt",
    ),
    (
        "0023-favoriten.md",
        1,
        "a23",
        5,
        Some(64),
        "SubagentHandback",
        "Stand ergänzt",
    ),
    (
        "Berichte abgleichen",
        2,
        "a31",
        7,
        None,
        "Grep",
        "Verlauf crates/tower-core/locales/de.toml",
    ),
    (
        "Changelog prüfen",
        2,
        "a32",
        2,
        Some(22),
        "SubagentHandback",
        "nichts zu ergänzen",
    ),
    (
        "Index der Specs",
        2,
        "a33",
        3,
        None,
        "Read",
        "docs/specs/README.md",
    ),
];

/// How long an agent that still works has been at it, in seconds.
const STILL_AT_WORK_SECONDS: u64 = 95;

/// What the steps of the agents of the example are, by the id of the call and of the agent.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExampleWorkflow {
    /// What Claude wrote and the call, while the workflow runs.
    running: Vec<Entry>,
    /// The same at the end of the workflow.
    finished: Vec<Entry>,
    /// The workflow as work in the background.
    task: BackgroundTask,
    /// `<call>/<agent>`.
    steps: BTreeMap<String, Vec<Step>>,
    /// The calls in full, by their id.
    tool_calls: BTreeMap<String, ToolCall>,
}

pub fn example_workflow() -> ExampleWorkflow {
    let (running, task) = play(RUNNING_CALL, false);
    let (finished, _) = play(FINISHED_CALL, true);

    let mut steps = BTreeMap::new();
    for (call, over) in [(RUNNING_CALL, false), (FINISHED_CALL, true)] {
        for (_, _, id, _, seconds, ..) in AGENTS {
            let at_work = !over && seconds.is_none();
            let files = MemoryFileSystem::new();
            files.add_file(
                format!("{TRANSCRIPT_DIR}/agent-{id}.jsonl"),
                &agent_transcript(id, at_work),
            );
            steps.insert(
                format!("{call}/{id}"),
                workflow::agent_steps(&files, Path::new(TRANSCRIPT_DIR), id, at_work),
            );
        }
    }

    let tool_calls = [RUNNING_CALL, FINISHED_CALL]
        .into_iter()
        .filter_map(|call| {
            let transcript = [call_line(call), launched_line(call)].join("\n");
            Some((call.to_string(), tool_call::find(&transcript, call)?))
        })
        .collect();

    ExampleWorkflow {
        running,
        finished,
        task: task.expect("the workflow starts a task"),
        steps,
        tool_calls,
    }
}

/// Plays the lines of a workflow through a conversation, up to its end if asked. Gives the
/// entries and the task it started.
fn play(call: &str, to_the_end: bool) -> (Vec<Entry>, Option<BackgroundTask>) {
    let mut lines = vec![
        json!({"type": "assistant", "message": {"content": [{"type": "text",
            "text": "Sieben Specs fehlt der Abschnitt „Stand der Umsetzung“. Den lasse ich je Spec von einem Agenten gegen den Code prüfen."}]}})
        .to_string(),
        call_line(call),
        json!({"type": "system", "subtype": "task_started", "task_id": TASK, "tool_use_id": call,
            "description": "Je Spec den Code prüfen", "task_type": "local_workflow",
            "workflow_name": "spec-umsetzung-nachtragen", "prompt": SCRIPT})
        .to_string(),
        launched_line(call),
    ];
    if to_the_end {
        lines.push(
            json!({"type": "system", "subtype": "task_notification", "task_id": TASK,
            "tool_use_id": call, "status": "completed",
            "usage": {"total_tokens": 412_870, "tool_uses": 34, "duration_ms": 214_000},
            "workflow_progress": progress(true), "workflow_progress_omitted": 0})
            .to_string(),
        );
    } else {
        lines.push(
            json!({"type": "system", "subtype": "task_progress", "task_id": TASK,
            "tool_use_id": call,
            "usage": {"total_tokens": 286_400, "tool_uses": 30, "duration_ms": 167_000},
            "workflow_progress": progress(false)})
            .to_string(),
        );
    }

    let mut conversation = Conversation::default();
    let mut task = None;
    for line in &lines {
        for event in claude_stream::parse(line) {
            if let StreamEvent::TaskStarted(started) = &event {
                task = Some(started.clone());
            }
            conversation.apply(&event);
        }
    }

    (conversation.entries().to_vec(), task)
}

fn call_line(call: &str) -> String {
    json!({"type": "assistant", "message": {"content": [{"type": "tool_use", "id": call,
        "name": "Workflow", "input": {"script": SCRIPT}}]}})
    .to_string()
}

fn launched_line(call: &str) -> String {
    json!({"type": "user", "message": {"content": [{"tool_use_id": call, "type": "tool_result",
        "content": format!("Workflow launched in background. Task ID: {TASK}\nSummary: Je Spec den Code prüfen\nTranscript dir: {TRANSCRIPT_DIR}\nRun ID: wf_b19f5502-c16\n\nYou will be notified when it completes.")}]}})
    .to_string()
}

/// The whole state of the workflow, as Claude Code reports it.
fn progress(over: bool) -> Value {
    let phases = [(1, "Prüfen"), (2, "Abgleichen")]
        .map(|(index, title)| json!({"type": "workflow_phase", "index": index, "title": title}));
    let mut started = START_MS;
    let agents = AGENTS.iter().zip(1_u32..).map(
        |((label, phase, id, calls, seconds, tool, summary), index)| {
            started += 2_000;
            let done = over || seconds.is_some();
            let mut agent = json!({"type": "workflow_agent", "index": index, "label": label,
                "phaseIndex": phase, "agentId": id, "model": "claude-fable-5-2",
                "state": if done { "done" } else { "start" }, "startedAt": started,
                "toolCalls": calls, "lastToolName": tool, "lastToolSummary": summary});
            agent["tokens"] = json!(calls * 11_930);
            let worked = seconds.unwrap_or(STILL_AT_WORK_SECONDS) * 1_000;
            if done {
                agent["durationMs"] = json!(worked);
            } else {
                agent["lastProgressAt"] = json!(started + worked);
            }
            agent
        },
    );

    Value::Array(phases.into_iter().chain(agents).collect())
}

/// What an agent wrote to its transcript: some reading, and an edit, which is still at work
/// while the agent is.
fn agent_transcript(id: &str, at_work: bool) -> String {
    let tool_use = |step: &str, name: &str, input: Value| {
        json!({"isSidechain": true, "agentId": id, "type": "assistant", "message": {"content": [
            {"type": "tool_use", "id": format!("{id}-{step}"), "name": name, "input": input}]}})
        .to_string()
    };
    let result = |step: &str| {
        json!({"isSidechain": true, "agentId": id, "type": "user", "message": {"content": [
            {"type": "tool_result", "tool_use_id": format!("{id}-{step}"), "content": "ok"}]}})
        .to_string()
    };

    [
        json!({"isSidechain": true, "agentId": id, "type": "user", "message": {"content": "Prüfe die Spec gegen den Code"}}).to_string(),
        tool_use("1", "Read", json!({"file_path": "docs/specs/README.md"})),
        result("1"),
        tool_use("2", "Grep", json!({"pattern": "Verlauf", "path": "crates/tower-core/locales/de.toml"})),
        result("2"),
        json!({"isSidechain": true, "agentId": id, "type": "assistant", "message": {"content": [
            {"type": "text", "text": "Drei Anforderungen sind umgesetzt, eine fehlt noch."}]}}).to_string(),
        tool_use("3", "Edit", json!({"file_path": "docs/specs/0023-favoriten.md"})),
        if at_work { String::new() } else { result("3") },
    ]
    .join("\n")
}
