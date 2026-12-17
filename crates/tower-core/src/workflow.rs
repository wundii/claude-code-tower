//! Workflows: many agents that the tool `Workflow` starts in phases (spec 0032).
//!
//! Claude Code reports a workflow as a task of the type `local_workflow`: its start names the
//! workflow and carries the script, its progress carries the whole state of the agents, and its
//! end the last state with the status. The steps of an agent are not in the stream; they stand
//! in a transcript of its own in the folder the answer of the call names. After a restart the
//! state at the end is in a file of the session (`workflows/<run>.json`).
//!
//! Only this module knows these formats. The rest of the core sees [`WorkflowReport`] and
//! [`Workflow`].

use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use crate::claude_stream::{self, StreamEvent};
use crate::conversation::{self, MOST_STEPS, Step, ToolOutcome};
use crate::file_system::FileSystem;

/// The name of the tool that starts a workflow.
pub const WORKFLOW_TOOL: &str = "Workflow";

/// What Claude Code calls the work of a workflow (`task_type`).
pub const WORKFLOW_TASK: &str = "local_workflow";

/// How much of an agent's transcript is read for its steps: only the last steps are kept.
const AGENT_TRANSCRIPT_BYTES: u64 = 400_000;

/// What the answer of the call names, line by line (seen 2026-12-17, Claude Code 2.1.349).
const TASK_ID_LINE: &str = "Task ID:";
const TRANSCRIPT_DIR_LINE: &str = "Transcript dir:";

/// A workflow as a tool call of the conversation shows it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Workflow {
    /// The id of its task, once Claude Code names it. With it the user can stop the workflow.
    pub task_id: Option<String>,
    pub name: String,
    pub description: String,
    pub status: WorkflowStatus,
    /// In their order. Empty for a workflow without phases.
    pub phases: Vec<WorkflowPhase>,
    /// In the order they started. Empty until Claude Code names the first.
    pub agents: Vec<WorkflowAgent>,
    /// How many agents are over, well or not.
    pub finished: u32,
    /// The index of the phase that is at work, or of the last one.
    pub phase: Option<u32>,
    /// All tool calls of all agents.
    pub tool_calls: u32,
    pub tokens: u32,
    pub duration_ms: u32,
    /// Where the transcripts of its agents lie. Only the core reads them.
    #[serde(skip)]
    pub transcript_dir: Option<String>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum WorkflowStatus {
    #[default]
    Running,
    Completed,
    Failed,
    Stopped,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkflowPhase {
    /// Counted from 1.
    pub index: u32,
    pub title: String,
}

/// One agent of a workflow.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkflowAgent {
    /// Counted from 1, in the order the agents started.
    pub index: u32,
    /// Its name in the script (`label`).
    pub label: String,
    /// The index of its phase, if the workflow has phases.
    pub phase: Option<u32>,
    /// The id its transcript is named after.
    pub agent_id: Option<String>,
    pub state: AgentState,
    pub tool_calls: u32,
    pub tokens: u32,
    /// How long it worked, as far as Claude Code said.
    pub duration_ms: u32,
    /// The tool it called last, and the main thing of that call.
    pub last_tool: Option<String>,
    pub last_summary: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum AgentState {
    Waiting,
    Running,
    Done,
    Failed,
    /// The workflow was stopped before the agent was done.
    Stopped,
}

/// What one line says about a workflow. Every part is optional: a line says only some.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct WorkflowReport {
    /// The task of the workflow.
    pub task: Option<String>,
    /// The tool call that started it.
    pub call: Option<String>,
    pub transcript_dir: Option<String>,
    pub name: Option<String>,
    pub description: Option<String>,
    /// The phases the script names, or the state names.
    pub phases: Option<Vec<WorkflowPhase>>,
    /// The whole state of the agents.
    pub agents: Option<Vec<WorkflowAgent>>,
    /// Tool calls by the index of the agent, for lines that carry only those.
    pub agent_tool_calls: Vec<(u32, u32)>,
    pub totals: Option<Totals>,
    /// Set at the end.
    pub status: Option<WorkflowStatus>,
}

/// The sums of a workflow.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Totals {
    pub tool_calls: u32,
    pub tokens: u32,
    pub duration_ms: u32,
}

impl Workflow {
    /// A workflow as its call starts it: with what the script says about itself, if the call
    /// hands one over, or else the name of a saved workflow.
    pub fn of_call(input: &Value) -> Workflow {
        let meta = input["script"].as_str().map_or_default(Meta::of_script);
        let name = meta
            .name
            .or_else(|| input["name"].as_str().map(str::to_string))
            .unwrap_or_default();

        Workflow {
            name,
            description: meta.description.unwrap_or_default(),
            phases: numbered(meta.phases),
            ..Workflow::default()
        }
    }

    /// The text that stands for the call in lists: its name, or else its description.
    pub fn summary(&self) -> String {
        if self.name.is_empty() {
            self.description.clone()
        } else {
            self.name.clone()
        }
    }

    pub fn is_running(&self) -> bool {
        self.status == WorkflowStatus::Running
    }

    /// Takes in what a line says. A status other than running ends the workflow.
    pub fn take(&mut self, report: &WorkflowReport) {
        if let Some(task) = &report.task {
            self.task_id = Some(task.clone());
        }
        if let Some(folder) = &report.transcript_dir {
            self.transcript_dir = Some(folder.clone());
        }
        if let Some(name) = report.name.as_ref().filter(|name| !name.is_empty()) {
            self.name.clone_from(name);
        }
        if let Some(description) = report.description.as_ref().filter(|text| !text.is_empty()) {
            self.description.clone_from(description);
        }
        if let Some(phases) = report.phases.as_ref().filter(|phases| !phases.is_empty()) {
            self.phases.clone_from(phases);
        }
        if let Some(agents) = &report.agents {
            let mut agents = agents.clone();
            agents.sort_by_key(|agent| agent.index);
            self.agents = agents;
        }
        for (index, calls) in &report.agent_tool_calls {
            if let Some(agent) = self.agents.iter_mut().find(|agent| agent.index == *index) {
                agent.tool_calls = *calls;
            }
        }
        if let Some(totals) = report.totals {
            self.tool_calls = totals.tool_calls;
            self.tokens = totals.tokens;
            self.duration_ms = totals.duration_ms;
        }
        match report.status {
            Some(WorkflowStatus::Running) => self.status = WorkflowStatus::Running,
            Some(status) => self.end(status),
            None => {}
        }

        self.count();
    }

    /// The workflow is over: agents that still run or wait end with it (WE1).
    pub fn end(&mut self, status: WorkflowStatus) {
        self.status = status;
        let ended = match status {
            WorkflowStatus::Running => return,
            WorkflowStatus::Completed => AgentState::Done,
            WorkflowStatus::Failed => AgentState::Failed,
            WorkflowStatus::Stopped => AgentState::Stopped,
        };
        for agent in &mut self.agents {
            if matches!(agent.state, AgentState::Running | AgentState::Waiting) {
                agent.state = ended;
            }
        }

        self.count();
    }

    /// Counts the agents that are over and finds the phase at work.
    fn count(&mut self) {
        let over = self
            .agents
            .iter()
            .filter(|agent| !matches!(agent.state, AgentState::Running | AgentState::Waiting))
            .count();
        self.finished = u32::try_from(over).unwrap_or(u32::MAX);

        let at_work = self
            .agents
            .iter()
            .find(|agent| agent.state == AgentState::Running)
            .or(self.agents.last());
        self.phase = at_work.and_then(|agent| agent.phase);
    }

    /// The agent with this id, if the workflow has it.
    pub fn agent(&self, agent_id: &str) -> Option<&WorkflowAgent> {
        self.agents
            .iter()
            .find(|agent| agent.agent_id.as_deref() == Some(agent_id))
    }
}

/// What a `system` line about a task says about a workflow: its start, its progress or its
/// end. `None` for lines about other work.
pub fn report_of_task_line(entry: &Value) -> Option<WorkflowReport> {
    let task = entry["task_id"].as_str()?.to_string();
    let call = entry["tool_use_id"].as_str().map(str::to_string);

    match entry["subtype"].as_str()? {
        "task_started" => {
            if entry["task_type"] != WORKFLOW_TASK {
                return None;
            }
            let meta = entry["prompt"].as_str().map_or_default(Meta::of_script);
            Some(WorkflowReport {
                task: Some(task),
                call,
                name: entry["workflow_name"]
                    .as_str()
                    .map(str::to_string)
                    .or(meta.name),
                description: meta
                    .description
                    .or_else(|| entry["description"].as_str().map(str::to_string)),
                phases: Some(numbered(meta.phases)),
                ..WorkflowReport::default()
            })
        }
        "task_progress" => {
            let has_progress = entry.get("workflow_progress").is_some();
            let tool_calls = agent_tool_calls(&entry["workflow_agent_tool_calls"]);
            if !has_progress && tool_calls.is_empty() {
                return None;
            }
            Some(WorkflowReport {
                task: Some(task),
                call,
                agent_tool_calls: tool_calls,
                totals: totals(&entry["usage"]),
                ..progress(&entry["workflow_progress"])
            })
        }
        "task_notification" => {
            let is_workflow = entry.get("workflow_progress").is_some()
                || entry.get("workflow_progress_omitted").is_some();
            if !is_workflow {
                return None;
            }
            Some(WorkflowReport {
                task: Some(task),
                call,
                totals: totals(&entry["usage"]),
                status: Some(status_of(entry["status"].as_str().unwrap_or_default())),
                ..progress(&entry["workflow_progress"])
            })
        }
        _ => None,
    }
}

/// What the answer to a call of `Workflow` says: which task runs it and where the transcripts
/// of its agents lie. `None` for any other result. Reads the structured part of the line if it
/// has one, otherwise the text.
pub fn launched(entry: &Value) -> Option<WorkflowReport> {
    let block = entry["message"]["content"]
        .as_array()?
        .iter()
        .find(|block| block["type"] == "tool_result")?;
    let call = block["tool_use_id"].as_str()?.to_string();

    let structured = ["tool_use_result", "toolUseResult"]
        .iter()
        .map(|name| &entry[*name])
        .find(|result| result["taskType"] == WORKFLOW_TASK);
    if let Some(result) = structured {
        return Some(WorkflowReport {
            call: Some(call),
            task: result["taskId"].as_str().map(str::to_string),
            transcript_dir: result["transcriptDir"].as_str().map(str::to_string),
            ..WorkflowReport::default()
        });
    }

    let text = result_text(&block["content"]);
    let line_after = |start: &str| {
        text.lines()
            .find_map(|line| line.split_once(start).map(|(_, rest)| rest))
            .map(|rest| rest.trim().to_string())
    };
    let transcript_dir = line_after(TRANSCRIPT_DIR_LINE)?;

    Some(WorkflowReport {
        call: Some(call),
        task: line_after(TASK_ID_LINE),
        transcript_dir: Some(transcript_dir),
        ..WorkflowReport::default()
    })
}

/// The text of a tool's result: a plain string or text blocks.
fn result_text(content: &Value) -> String {
    if let Some(text) = content.as_str() {
        return text.to_string();
    }

    content
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|block| block["text"].as_str())
        .collect::<Vec<_>>()
        .join("\n")
}

/// What the file of a session says about a workflow at its end, for the task it names.
pub fn report_of_ended_run(file: &Value) -> Option<WorkflowReport> {
    let task = file["taskId"].as_str()?.to_string();
    let titles = file["phases"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|phase| phase["title"].as_str().map(str::to_string))
        .collect();
    let whole = progress(&file["workflowProgress"]);

    Some(WorkflowReport {
        task: Some(task),
        name: file["workflowName"].as_str().map(str::to_string),
        description: file["summary"].as_str().map(str::to_string),
        phases: whole
            .phases
            .filter(|phases| !phases.is_empty())
            .or(Some(numbered(titles))),
        agents: whole.agents,
        totals: Some(Totals {
            tool_calls: number(&file["totalToolCalls"]),
            tokens: number(&file["totalTokens"]),
            duration_ms: number(&file["durationMs"]),
        }),
        status: Some(status_of(file["status"].as_str().unwrap_or_default())),
        ..WorkflowReport::default()
    })
}

/// The files of a session folder that hold workflows at their end.
pub fn ended_runs(file_system: &dyn FileSystem, session_folder: &Path) -> Vec<WorkflowReport> {
    let folder = session_folder.join("workflows");
    let files = file_system.list_files(&folder).unwrap_or_default();

    files
        .iter()
        .filter(|file| {
            Path::new(&file.name)
                .extension()
                .is_some_and(|extension| extension.eq_ignore_ascii_case("json"))
        })
        .filter_map(|file| {
            let text = file_system.read_text(&folder.join(&file.name)).ok()??;
            let value: Value = serde_json::from_str(&text).ok()?;
            report_of_ended_run(&value)
        })
        .collect()
}

/// What an agent of a workflow did, read from the end of its transcript, oldest first. Steps
/// still open when the agent no longer runs did not get to their end. Empty if the transcript
/// cannot be read.
pub fn agent_steps(
    file_system: &dyn FileSystem,
    transcript_dir: &Path,
    agent_id: &str,
    running: bool,
) -> Vec<Step> {
    // The id names a file: it must not lead anywhere else.
    if agent_id.is_empty() || !agent_id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Vec::new();
    }
    let path: PathBuf = transcript_dir.join(format!("agent-{agent_id}.jsonl"));
    let Ok(text) = file_system.read_end(&path, AGENT_TRANSCRIPT_BYTES) else {
        return Vec::new();
    };

    let mut steps = Vec::new();
    for line in text.lines() {
        for event in claude_stream::parse_of_subagent(agent_id, line) {
            if let StreamEvent::Subagent { event, .. } = event {
                conversation::take_step(&mut steps, &event);
            }
        }
    }
    if steps.len() > MOST_STEPS {
        let beyond = steps.len() - MOST_STEPS;
        steps.drain(..beyond);
    }
    if !running {
        for step in &mut steps {
            if step.outcome == ToolOutcome::Running {
                step.outcome = ToolOutcome::Failed;
            }
        }
    }

    steps
}

/// The phases and agents of a whole state (`workflow_progress`).
fn progress(items: &Value) -> WorkflowReport {
    let Some(items) = items.as_array() else {
        return WorkflowReport::default();
    };

    let phases = items
        .iter()
        .filter(|item| item["type"] == "workflow_phase")
        .filter_map(|item| {
            Some(WorkflowPhase {
                index: u32::try_from(item["index"].as_u64()?).ok()?,
                title: item["title"].as_str().unwrap_or_default().to_string(),
            })
        })
        .collect();
    let agents = items
        .iter()
        .filter(|item| item["type"] == "workflow_agent")
        .filter_map(agent)
        .collect();

    WorkflowReport {
        phases: Some(phases),
        agents: Some(agents),
        ..WorkflowReport::default()
    }
}

fn agent(item: &Value) -> Option<WorkflowAgent> {
    let duration_ms = item["durationMs"].as_u64().or_else(|| {
        let started = item["startedAt"].as_u64()?;
        item["lastProgressAt"].as_u64()?.checked_sub(started)
    });

    Some(WorkflowAgent {
        index: u32::try_from(item["index"].as_u64()?).ok()?,
        label: item["label"].as_str().unwrap_or_default().to_string(),
        phase: item["phaseIndex"]
            .as_u64()
            .and_then(|index| u32::try_from(index).ok()),
        agent_id: item["agentId"].as_str().map(str::to_string),
        state: agent_state_of(item["state"].as_str().unwrap_or_default()),
        tool_calls: number(&item["toolCalls"]),
        tokens: number(&item["tokens"]),
        duration_ms: duration_ms.map_or(0, |millis| u32::try_from(millis).unwrap_or(u32::MAX)),
        last_tool: item["lastToolName"].as_str().map(str::to_string),
        last_summary: item["lastToolSummary"].as_str().map(str::to_string),
    })
}

fn agent_tool_calls(items: &Value) -> Vec<(u32, u32)> {
    items
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| {
            let index = u32::try_from(item["index"].as_u64()?).ok()?;
            Some((index, number(&item["toolCalls"])))
        })
        .collect()
}

fn totals(usage: &Value) -> Option<Totals> {
    if !usage.is_object() {
        return None;
    }

    Some(Totals {
        tool_calls: number(&usage["tool_uses"]),
        tokens: number(&usage["total_tokens"]),
        duration_ms: number(&usage["duration_ms"]),
    })
}

fn number(value: &Value) -> u32 {
    value
        .as_u64()
        .map_or(0, |number| u32::try_from(number).unwrap_or(u32::MAX))
}

/// Only `start` and `done` are seen (2026-12-17). Waiting is guessed; anything else is taken as
/// a failure (spec 0032, "Offen").
fn agent_state_of(state: &str) -> AgentState {
    match state {
        "start" | "running" => AgentState::Running,
        "done" | "completed" => AgentState::Done,
        "queued" | "pending" | "waiting" => AgentState::Waiting,
        _ => AgentState::Failed,
    }
}

fn status_of(status: &str) -> WorkflowStatus {
    match status {
        "running" | "pending" => WorkflowStatus::Running,
        "completed" => WorkflowStatus::Completed,
        "killed" | "stopped" => WorkflowStatus::Stopped,
        _ => WorkflowStatus::Failed,
    }
}

fn numbered(titles: Vec<String>) -> Vec<WorkflowPhase> {
    titles
        .into_iter()
        .zip(1..)
        .map(|(title, index)| WorkflowPhase { index, title })
        .collect()
}

/// What the head of a script says about the workflow: `export const meta = { name,
/// description, phases }`. The script is JavaScript; only that object is read.
#[derive(Debug, Default, PartialEq, Eq)]
struct Meta {
    name: Option<String>,
    description: Option<String>,
    /// The titles of the phases.
    phases: Vec<String>,
}

impl Meta {
    fn of_script(script: &str) -> Meta {
        let tokens = tokens(script);
        let start = tokens.windows(3).position(|three| {
            matches!(three, [Token::Word(word), Token::Mark('='), Token::Mark('{')] if word == "meta")
        });
        let Some(start) = start else {
            return Meta::default();
        };

        let mut meta = Meta::default();
        let mut depth = 0;
        // The key of the top level the tokens are in, and whether a title is next.
        let mut key: Option<&str> = None;
        let mut title_next = false;
        for (position, token) in tokens.iter().enumerate().skip(start + 2) {
            match token {
                Token::Mark('{' | '[') => depth += 1,
                Token::Mark('}' | ']') => {
                    depth -= 1;
                    if depth == 0 {
                        break;
                    }
                }
                Token::Mark(',') if depth == 1 => key = None,
                Token::Word(word) if tokens.get(position + 1) == Some(&Token::Mark(':')) => {
                    if depth == 1 {
                        key = Some(word.as_str());
                    }
                    title_next = depth > 1 && word == "title";
                }
                Token::Text(text) => match (key, depth) {
                    (Some("name"), 1) => meta.name = Some(text.clone()),
                    (Some("description"), 1) => meta.description = Some(text.clone()),
                    // A phase is a title in an object or a plain string in the list.
                    (Some("phases"), _) if depth == 2 || (depth == 3 && title_next) => {
                        meta.phases.push(text.clone());
                        title_next = false;
                    }
                    _ => title_next = false,
                },
                _ => {}
            }
        }

        meta
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum Token {
    Word(String),
    Text(String),
    Mark(char),
}

/// The words, strings and marks of a piece of JavaScript. Comments are skipped; numbers and
/// the like become marks, which is enough for reading an object of strings.
fn tokens(script: &str) -> Vec<Token> {
    let characters: Vec<char> = script.chars().collect();
    let mut tokens = Vec::new();
    let mut at = 0;

    while let Some(&character) = characters.get(at) {
        let next = characters.get(at + 1).copied();
        if character.is_whitespace() {
            at += 1;
        } else if character == '/' && next == Some('/') {
            while characters.get(at).is_some_and(|c| *c != '\n') {
                at += 1;
            }
        } else if character == '/' && next == Some('*') {
            at += 2;
            while at < characters.len()
                && !(characters[at] == '*' && characters.get(at + 1) == Some(&'/'))
            {
                at += 1;
            }
            at += 2;
        } else if matches!(character, '\'' | '"' | '`') {
            let (text, end) = string_at(&characters, at);
            tokens.push(Token::Text(text));
            at = end;
        } else if character.is_alphabetic() || character == '_' || character == '$' {
            let start = at;
            while characters
                .get(at)
                .is_some_and(|c| c.is_alphanumeric() || *c == '_' || *c == '$')
            {
                at += 1;
            }
            tokens.push(Token::Word(characters[start..at].iter().collect()));
        } else {
            tokens.push(Token::Mark(character));
            at += 1;
        }
    }

    tokens
}

/// The string that starts with the quote at `start`, and the position after its end.
fn string_at(characters: &[char], start: usize) -> (String, usize) {
    let quote = characters[start];
    let mut text = String::new();
    let mut at = start + 1;

    while let Some(&character) = characters.get(at) {
        at += 1;
        if character == quote {
            break;
        }
        if character != '\\' {
            text.push(character);
            continue;
        }
        let Some(&escaped) = characters.get(at) else {
            break;
        };
        at += 1;
        text.push(match escaped {
            'n' => '\n',
            't' => '\t',
            other => other,
        });
    }

    (text, at)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::file_system::MemoryFileSystem;

    /// The script of the probe of 2026-12-17, shortened.
    const SCRIPT: &str = "export const meta = {\n  name: 'probe-eins-zwei',\n  description: 'Zwei kleine Probe-Agenten: einer antwortet \"eins\"',\n  phases: [{ title: 'Eins', detail: 'erster antwortet eins' }, { title: 'Zwei', detail: 'zweiter führt echo zwei aus' }],\n}\nphase('Eins')\nconst eins = await agent('Antworte nur mit dem Wort \"eins\".', { label: 'erster', phase: 'Eins' })\nreturn { eins }";

    fn agent_item(index: u32, label: &str, state: &str) -> Value {
        json!({"type": "workflow_agent", "index": index, "label": label, "phaseIndex": index,
            "phaseTitle": "Eins", "agentId": format!("a{index}"), "model": "claude-haiku-5-5",
            "state": state, "startedAt": 1_797_514_558_394_u64, "lastProgressAt": 1_797_514_559_967_u64})
    }

    fn phases() -> Vec<Value> {
        vec![
            json!({"type": "workflow_phase", "index": 1, "title": "Eins"}),
            json!({"type": "workflow_phase", "index": 2, "title": "Zwei"}),
        ]
    }

    #[test]
    fn reads_name_description_and_phases_from_the_head_of_the_script() {
        assert_eq!(
            Meta::of_script(SCRIPT),
            Meta {
                name: Some("probe-eins-zwei".to_string()),
                description: Some(
                    "Zwei kleine Probe-Agenten: einer antwortet \"eins\"".to_string()
                ),
                phases: vec!["Eins".to_string(), "Zwei".to_string()],
            }
        );
    }

    #[test]
    fn phases_may_be_plain_strings_and_a_script_without_a_head_says_nothing() {
        let plain = "// a comment with name: 'x'\nexport const meta = { name: \"n\", phases: ['A', `B`], other: { name: 'no' } }";

        let meta = Meta::of_script(plain);

        assert_eq!(meta.name.as_deref(), Some("n"));
        assert_eq!(meta.phases, ["A", "B"]);
        assert_eq!(Meta::of_script("await agent('x')"), Meta::default());
    }

    #[test]
    fn a_call_starts_a_workflow_with_what_its_script_says() {
        let workflow = Workflow::of_call(&json!({"script": SCRIPT}));

        assert_eq!(workflow.name, "probe-eins-zwei");
        assert_eq!(workflow.phases.len(), 2);
        assert_eq!(workflow.phases[1].title, "Zwei");
        assert_eq!(workflow.status, WorkflowStatus::Running);
        assert_eq!(workflow.agents, []);
        assert_eq!(
            Workflow::of_call(&json!({"name": "gespeichert"})).summary(),
            "gespeichert"
        );
    }

    #[test]
    fn the_start_of_the_task_names_the_workflow() {
        let line = json!({"type": "system", "subtype": "task_started", "task_id": "w7",
            "tool_use_id": "t1", "description": "Zwei kleine Probe-Agenten", "task_type": "local_workflow",
            "workflow_name": "probe-eins-zwei", "prompt": SCRIPT});

        let report = report_of_task_line(&line).expect("a workflow");

        assert_eq!(report.task.as_deref(), Some("w7"));
        assert_eq!(report.call.as_deref(), Some("t1"));
        assert_eq!(report.name.as_deref(), Some("probe-eins-zwei"));
        assert_eq!(report.phases.map(|phases| phases.len()), Some(2));
    }

    #[test]
    fn lines_about_other_tasks_say_nothing_about_a_workflow() {
        let agent = json!({"type": "system", "subtype": "task_started", "task_id": "a1",
            "task_type": "local_agent"});
        let progress = json!({"type": "system", "subtype": "task_progress", "task_id": "a1",
            "usage": {"total_tokens": 5}, "last_tool_name": "Read"});
        let ended = json!({"type": "system", "subtype": "task_notification", "task_id": "a1",
            "status": "completed"});

        for line in [agent, progress, ended] {
            assert_eq!(report_of_task_line(&line), None);
        }
    }

    #[test]
    fn progress_carries_the_whole_state_of_phases_and_agents() {
        let mut items = phases();
        items.push(agent_item(1, "erster", "done"));
        items.push(agent_item(2, "zweiter", "start"));
        items[2]["toolCalls"] = json!(1);
        items[2]["durationMs"] = json!(1573);
        items[2]["lastToolName"] = json!("SubagentHandback");
        items[2]["lastToolSummary"] = json!("eins");
        let line = json!({"type": "system", "subtype": "task_progress", "task_id": "w7",
            "tool_use_id": "t1", "usage": {"total_tokens": 22_665, "tool_uses": 1, "duration_ms": 1601},
            "workflow_progress": items});
        let mut workflow = Workflow::of_call(&json!({"script": SCRIPT}));

        workflow.take(&report_of_task_line(&line).expect("progress"));

        assert_eq!(workflow.agents.len(), 2);
        assert_eq!(workflow.agents[0].state, AgentState::Done);
        assert_eq!(workflow.agents[0].duration_ms, 1573);
        assert_eq!(
            workflow.agents[0].last_tool.as_deref(),
            Some("SubagentHandback")
        );
        assert_eq!(workflow.agents[1].state, AgentState::Running);
        // Without a duration of its own, the time up to its last progress.
        assert_eq!(workflow.agents[1].duration_ms, 1573);
        assert_eq!(workflow.finished, 1);
        assert_eq!(workflow.phase, Some(2));
        assert_eq!(workflow.tokens, 22_665);
        assert_eq!(workflow.task_id.as_deref(), Some("w7"));
    }

    #[test]
    fn a_line_with_only_tool_calls_counts_them_for_the_agent() {
        let mut items = phases();
        items.push(agent_item(1, "erster", "start"));
        let mut workflow = Workflow::default();
        workflow.take(&progress(&json!(items)));
        let line = json!({"type": "system", "subtype": "task_progress", "task_id": "w7",
            "usage": {"total_tokens": 22_665, "tool_uses": 3, "duration_ms": 1352},
            "workflow_agent_tool_calls": [{"index": 1, "toolCalls": 3}]});

        workflow.take(&report_of_task_line(&line).expect("progress"));

        assert_eq!(workflow.agents[0].tool_calls, 3);
        assert_eq!(workflow.tool_calls, 3);
    }

    #[test]
    fn the_end_settles_agents_that_still_run_with_the_state_of_the_workflow() {
        let mut items = phases();
        items.push(agent_item(1, "erster", "done"));
        items.push(agent_item(2, "zweiter", "start"));
        let line = json!({"type": "system", "subtype": "task_notification", "task_id": "w7",
            "tool_use_id": "t1", "status": "stopped", "usage": {"total_tokens": 9, "tool_uses": 2, "duration_ms": 4486},
            "workflow_progress": items, "workflow_progress_omitted": 0});
        let mut workflow = Workflow::default();

        workflow.take(&report_of_task_line(&line).expect("the end"));

        assert_eq!(workflow.status, WorkflowStatus::Stopped);
        assert_eq!(workflow.agents[0].state, AgentState::Done);
        assert_eq!(workflow.agents[1].state, AgentState::Stopped);
        assert_eq!(workflow.finished, 2);
        assert_eq!(workflow.duration_ms, 4486);
    }

    #[test]
    fn statuses_and_states_of_claude_code_are_read() {
        assert_eq!(status_of("completed"), WorkflowStatus::Completed);
        assert_eq!(status_of("killed"), WorkflowStatus::Stopped);
        assert_eq!(status_of("failed"), WorkflowStatus::Failed);
        assert_eq!(status_of("something-new"), WorkflowStatus::Failed);
        assert_eq!(agent_state_of("start"), AgentState::Running);
        assert_eq!(agent_state_of("done"), AgentState::Done);
        assert_eq!(agent_state_of("error"), AgentState::Failed);
    }

    #[test]
    fn the_answer_of_the_call_names_task_and_transcript_folder() {
        let structured = json!({"type": "user", "message": {"content": [{"tool_use_id": "t1",
            "type": "tool_result", "content": "Workflow launched in background. Task ID: w7"}]},
            "toolUseResult": {"status": "async_launched", "taskId": "w7", "taskType": "local_workflow",
                "runId": "wf_b19", "transcriptDir": "/c/s1/subagents/workflows/wf_b19"}});
        let text_only = json!({"type": "user", "message": {"content": [{"tool_use_id": "t1",
            "type": "tool_result", "content": "Workflow launched in background. Task ID: w7\nSummary: Zwei\nTranscript dir: /c/s1/subagents/workflows/wf_b19\nRun ID: wf_b19"}]}});

        for line in [structured, text_only] {
            let report = launched(&line).expect("a workflow");
            assert_eq!(report.call.as_deref(), Some("t1"));
            assert_eq!(report.task.as_deref(), Some("w7"));
            assert_eq!(
                report.transcript_dir.as_deref(),
                Some("/c/s1/subagents/workflows/wf_b19")
            );
        }
    }

    #[test]
    fn other_results_name_no_workflow() {
        let line = json!({"type": "user", "message": {"content": [{"tool_use_id": "t1",
            "type": "tool_result", "content": "ok"}]}, "toolUseResult": {"stdout": "ok"}});

        assert_eq!(launched(&line), None);
    }

    #[test]
    fn the_file_of_the_session_holds_the_workflow_at_its_end() {
        let files = MemoryFileSystem::new();
        let mut items = phases();
        items.push(agent_item(1, "erster", "done"));
        items.push(agent_item(2, "zweiter", "done"));
        files.add_file(
            "/c/s1/workflows/wf_b19.json",
            &json!({"runId": "wf_b19", "taskId": "w7", "status": "completed",
                "workflowName": "probe-eins-zwei", "summary": "Zwei kleine Probe-Agenten",
                "phases": [{"title": "Eins"}, {"title": "Zwei"}], "durationMs": 4486,
                "workflowProgress": items, "totalTokens": 47_965, "totalToolCalls": 3})
            .to_string(),
        );
        files.add_file("/c/s1/workflows/scripts/probe.js", "export const meta = {}");

        let reports = ended_runs(&files, Path::new("/c/s1"));
        let mut workflow = Workflow::default();
        workflow.take(&reports[0]);

        assert_eq!(reports.len(), 1);
        assert_eq!(workflow.task_id.as_deref(), Some("w7"));
        assert_eq!(workflow.status, WorkflowStatus::Completed);
        assert_eq!(workflow.name, "probe-eins-zwei");
        assert_eq!(workflow.finished, 2);
        assert_eq!(workflow.tool_calls, 3);
        assert_eq!(workflow.phases.len(), 2);
    }

    #[test]
    fn the_steps_of_an_agent_come_from_its_transcript() {
        let files = MemoryFileSystem::new();
        let lines = [
            json!({"isSidechain": true, "agentId": "a6561", "type": "user", "message": {"role": "user", "content": "Führe echo zwei aus"}}),
            json!({"isSidechain": true, "type": "attachment", "attachment": {"type": "deferred_tools_delta"}}),
            json!({"isSidechain": true, "type": "assistant", "message": {"content": [
                {"type": "tool_use", "id": "s1", "name": "Bash", "input": {"command": "echo zwei", "description": "Print"}}]}}),
            json!({"isSidechain": true, "type": "user", "message": {"content": [
                {"type": "tool_result", "tool_use_id": "s1", "content": "zwei"}]}}),
            json!({"isSidechain": true, "type": "assistant", "message": {"content": [
                {"type": "tool_use", "id": "s2", "name": "SubagentHandback", "input": {"message": "zwei"}}]}}),
        ]
        .map(|line| line.to_string())
        .join("\n");
        files.add_file("/c/wf/agent-a6561.jsonl", &lines);

        let running = agent_steps(&files, Path::new("/c/wf"), "a6561", true);
        let over = agent_steps(&files, Path::new("/c/wf"), "a6561", false);

        assert_eq!(running.len(), 2);
        assert_eq!(running[0].name.as_deref(), Some("Bash"));
        assert_eq!(running[0].summary, "echo zwei");
        assert_eq!(running[0].outcome, ToolOutcome::Succeeded);
        assert_eq!(running[1].outcome, ToolOutcome::Running);
        assert_eq!(over[1].outcome, ToolOutcome::Failed);
    }

    #[test]
    fn an_agent_id_that_leads_elsewhere_has_no_steps() {
        let files = MemoryFileSystem::new();
        files.add_file("/c/secret.jsonl", "x");

        assert_eq!(
            agent_steps(&files, Path::new("/c/wf"), "../secret", true),
            []
        );
    }
}
