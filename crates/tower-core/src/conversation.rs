//! A conversation as Tower shows it: what the user wrote, what Claude answered, which tools
//! it called (spec 0001, K1 to K3 and K9).

use serde::Serialize;
use serde_json::Value;
use specta::Type;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

use crate::bash_changes::BashChanges;
use crate::claude_stream::{BackgroundTask, StreamEvent};
use crate::composer::{MessageImage, PastedPart};
use crate::session_details::PermissionMode;
use crate::tool_picture::{self, PictureFile};
use crate::workflow::{self, Workflow, WorkflowReport, WorkflowStatus};
use crate::worktree::{self, Worktree, WorktreeCall};

const TOOL_SUMMARY_LENGTH: usize = 160;
/// The tool that runs shell commands.
const BASH_TOOL: &str = "Bash";

/// One entry of a conversation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Entry {
    /// A message the user wrote.
    User {
        text: String,
        /// When it was sent, in seconds since 1970 (UTC), if that is known.
        #[serde(rename = "sentSeconds")]
        sent_seconds: Option<u32>,
        /// The large texts pasted into it. `text` shows each by its placeholder.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        pastes: Vec<PastedPart>,
        /// The images that went along, in the order of their marks in `text`.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        images: Vec<MessageImage>,
    },
    /// A piece of Claude's answer. While `streaming`, more text is still coming.
    Assistant { text: String, streaming: bool },
    /// A tool call, as one line: the tool's name and the main thing of its input.
    Tool {
        id: String,
        name: String,
        summary: String,
        outcome: ToolOutcome,
        /// What the subagent did that this call started, oldest first. Empty for all
        /// other tools. Only the last `MOST_STEPS` are kept.
        steps: Vec<Step>,
        /// The id of the subagent this call started, while that still runs. With it the
        /// user can stop the subagent alone.
        task: Option<String>,
        /// The page this call wrote: the full path of the `.htm` or `.html` file that
        /// `Write`, `Edit` or `MultiEdit` worked on. The user can open it in the browser.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        page: Option<String>,
        /// The picture this call read or wrote, to be shown below its line.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        picture: Option<PictureFile>,
        /// The files that changed while this call of `Bash` ran, to be shown below its line.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        changes: Option<BashChanges>,
        /// The workflow this call of `Workflow` started: its phases and agents (spec 0032).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        workflow: Option<Box<Workflow>>,
        /// The worktree this call of `Bash` made, with what changed in it since (spec 0034).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        worktree: Option<Box<Worktree>>,
        /// The tokens the subagent of this call used so far (spec 0032, WK6).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        tokens: Option<u32>,
        /// When the call began, in seconds since 1970 (UTC), if that is known.
        #[serde(
            rename = "startedSeconds",
            default,
            skip_serializing_if = "Option::is_none"
        )]
        started_seconds: Option<u32>,
        /// How many seconds the call took, once it is over and both its ends are known.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        seconds: Option<u32>,
    },
    /// Claude Code asks whether it may use a tool (spec 0001, R1 to R3).
    Permission {
        #[serde(rename = "requestId")]
        request_id: String,
        tool: String,
        summary: String,
        decision: Decision,
    },
    /// Claude asks the user questions with options to pick from (R5 to R8).
    Question {
        #[serde(rename = "requestId")]
        request_id: String,
        questions: Vec<Question>,
        answer: Answer,
    },
    /// Something Tower has to say about the session itself.
    Notice { notice: Notice },
}

/// What Claude Code calls the work of a subagent (`task_type`).
const SUBAGENT_TASK: &str = "local_agent";

/// How many steps of a subagent a tool call keeps. Older ones are dropped.
pub const MOST_STEPS: usize = 200;
/// How much of a subagent's text a step shows.
const STEP_TEXT_LENGTH: usize = 300;

/// One thing a subagent did: a tool it called or a text it wrote.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    /// The id of the tool call. Empty for a text.
    pub id: String,
    /// The tool's name. `None` for a text.
    pub name: Option<String>,
    /// The main thing of the tool's input, or the start of the text.
    pub summary: String,
    pub outcome: ToolOutcome,
}

/// What became of a request for a permission.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Decision {
    /// The user has not decided yet.
    Open,
    Allowed,
    Denied,
    /// The session stopped before the user decided.
    Dropped,
}

/// One question with its options.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Question {
    pub question: String,
    /// A word or two that say what the question is about.
    pub header: String,
    pub options: Vec<QuestionOption>,
    /// The user may pick several options. Otherwise exactly one.
    pub multi_select: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct QuestionOption {
    pub label: String,
    pub description: String,
    /// What Claude shows of the option, e.g. a sketch or some code. Mostly there is none.
    pub preview: Option<String>,
}

/// What became of a set of questions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Answer {
    /// The user has not answered yet.
    Open,
    /// One answer per question, in the order of the questions.
    Given { answers: Vec<String> },
    /// The session stopped before the user answered.
    Dropped,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ToolOutcome {
    Running,
    Succeeded,
    Failed,
}

/// The command that logs Claude Code in again, on its own config folder.
pub const LOGIN_COMMAND: &str = "claude auth login";

/// What Claude Code says, in whatever case, when a turn fails because the login is gone.
const LOGIN_FAILURES: [&str; 7] = [
    "failed to authenticate",
    "authentication_error",
    "claude auth login",
    "run /login",
    "oauth token has expired",
    "invalid api key",
    "not logged in",
];

impl Notice {
    /// The notice for a turn Claude Code reported as failed with `reason`: that the user has
    /// to log in again, if that is what the reason says.
    pub fn turn_failed(reason: String) -> Notice {
        let said = reason.to_lowercase();

        if LOGIN_FAILURES.iter().any(|failure| said.contains(failure)) {
            Notice::LoginNeeded {
                reason,
                command: LOGIN_COMMAND.to_string(),
            }
        } else {
            Notice::TurnFailed { reason }
        }
    }
}

/// The entries as they are told for a session whose account has the config folder `folder`:
/// the command that logs in again points Claude Code to that folder.
pub fn on_config_folder(mut entries: Vec<Entry>, folder: &Path) -> Vec<Entry> {
    for entry in &mut entries {
        if let Entry::Notice {
            notice: Notice::LoginNeeded { command, .. },
        } = entry
        {
            *command = format!(
                "{}='{}' {LOGIN_COMMAND}",
                crate::claude_process::CONFIG_FOLDER_VARIABLE,
                folder.display()
            );
        }
    }

    entries
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Notice {
    /// Claude Code reported that the turn failed.
    TurnFailed { reason: String },
    /// The turn failed because Claude Code is not logged in any more: the login ran out or
    /// its token is not accepted.
    LoginNeeded {
        /// What Claude Code said.
        reason: String,
        /// The command that logs in again, for the account the session runs on.
        command: String,
    },
    /// The process of Claude Code ended although nobody closed the session.
    ProcessEnded,
    /// The process of Claude Code could not be started.
    StartFailed { reason: String },
    /// Claude Code made the conversation shorter to free its context.
    Compacted {
        /// What it goes on with. `None` until Claude Code says it.
        summary: Option<String>,
    },
    /// The user stopped the turn.
    TurnStopped,
    /// Claude Code did not change to the permission mode the user picked.
    ModeRefused {
        mode: PermissionMode,
        reason: String,
    },
}

/// The entries of a conversation, oldest first.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Conversation {
    entries: Vec<Entry>,
    /// The folder of the session: a relative folder in a command is taken from there.
    folder: Option<PathBuf>,
    /// The worktrees that calls still running make, by the id of their call. A worktree
    /// counts once its call succeeds (spec 0034, E1).
    making_worktrees: HashMap<String, WorktreeCall>,
    /// When what is taken in next happened, in seconds since 1970, if that is known.
    now: Option<u32>,
}

impl Conversation {
    /// An empty conversation of a session that works in `folder`.
    pub fn in_folder(folder: &Path) -> Self {
        Self {
            folder: Some(folder.to_path_buf()),
            ..Self::default()
        }
    }

    pub fn entries(&self) -> &[Entry] {
        &self.entries
    }

    /// Says when what is taken in next happened: a tool call notes when it began and how
    /// long it took. `None` if that is not known.
    pub fn at(&mut self, now: Option<u32>) {
        self.now = now;
    }

    /// The picture the tool call read or wrote. `None` if there is no such call or if it is
    /// about no picture.
    pub fn picture_of(&self, tool_id: &str) -> Option<&PictureFile> {
        self.entries.iter().rev().find_map(|entry| match entry {
            Entry::Tool { id, picture, .. } if id == tool_id => picture.as_ref(),
            _ => None,
        })
    }

    /// Adds an entry at the end and returns its position.
    pub fn push(&mut self, entry: Entry) -> usize {
        self.entries.push(entry);
        self.entries.len() - 1
    }

    /// Adds a piece of text to the answer that is being written, or begins one. Returns the
    /// position of that answer.
    fn write_on(&mut self, text: &str) -> usize {
        if let Some(Entry::Assistant {
            text: written,
            streaming: true,
        }) = self.entries.last_mut()
        {
            written.push_str(text);
            return self.entries.len() - 1;
        }

        self.push(Entry::Assistant {
            text: text.to_string(),
            streaming: true,
        })
    }

    /// Takes in what happened. Returns the position of the first entry that changed or was
    /// added, or `None` if the entries stay as they are.
    pub fn apply(&mut self, event: &StreamEvent) -> Option<usize> {
        match event {
            StreamEvent::TextDelta(text) => Some(self.write_on(text)),
            StreamEvent::Text(text) => {
                // The finished text replaces the pieces that came in before it.
                if let Some(Entry::Assistant {
                    text: written,
                    streaming,
                }) = self.entries.last_mut()
                    && *streaming
                {
                    written.clone_from(text);
                    *streaming = false;
                    return Some(self.entries.len() - 1);
                }

                Some(self.push(Entry::Assistant {
                    text: text.clone(),
                    streaming: false,
                }))
            }
            StreamEvent::ToolUse { id, name, input } => {
                let changed = self.settle(ToolOutcome::Running);
                let workflow =
                    (name == workflow::WORKFLOW_TOOL).then(|| Box::new(Workflow::of_call(input)));
                let summary = match &workflow {
                    Some(workflow) => workflow.summary(),
                    None => tool_summary(input),
                };
                let added = self.push(Entry::Tool {
                    id: id.clone(),
                    name: name.clone(),
                    summary,
                    outcome: ToolOutcome::Running,
                    steps: Vec::new(),
                    task: None,
                    page: crate::links::written_page(name, input),
                    picture: tool_picture::of_call(name, input),
                    changes: None,
                    workflow,
                    worktree: None,
                    tokens: None,
                    started_seconds: self.now,
                    seconds: None,
                });
                if let Some(call) = self.worktree_call(name, input) {
                    self.making_worktrees.insert(id.clone(), call);
                }

                Some(changed.unwrap_or(added))
            }
            StreamEvent::Subagent { agent, event } => self.apply_step(agent, event),
            StreamEvent::ToolResult { id, failed } => self.tool_result(id, *failed),
            StreamEvent::FilesChanged { id, changes } => self.files_changed(id, changes),
            StreamEvent::AgentTokens { id, tokens } => self.agent_tokens(id, *tokens),
            StreamEvent::Request {
                request_id,
                tool,
                input,
            } => {
                let changed = self.settle(ToolOutcome::Running);
                let entry = match questions(tool, input) {
                    Some(questions) => Entry::Question {
                        request_id: request_id.clone(),
                        questions,
                        answer: Answer::Open,
                    },
                    None => Entry::Permission {
                        request_id: request_id.clone(),
                        tool: tool.clone(),
                        summary: tool_summary(input),
                        decision: Decision::Open,
                    },
                };
                let added = self.push(entry);

                Some(changed.unwrap_or(added))
            }
            // Usage is about the account, details and the conversation's id are about the
            // session, not about this conversation.
            StreamEvent::Usage(_)
            | StreamEvent::Details(_)
            | StreamEvent::Commands(_)
            | StreamEvent::Written { .. }
            | StreamEvent::Suggestion(_)
            | StreamEvent::Started { .. }
            | StreamEvent::ConversationReset => None,
            StreamEvent::TaskStarted(started) => self.task_started(started),
            StreamEvent::Workflow(report) => self.take_workflow(report),
            StreamEvent::TaskChanged { id, ended, .. } => {
                ended.then(|| self.task_ended(id)).flatten()
            }
            StreamEvent::Compacted => Some(self.push(Entry::Notice {
                notice: Notice::Compacted { summary: None },
            })),
            StreamEvent::CompactSummary(text) => self.compact_summary(text),
            StreamEvent::ModeRefused { mode, reason } => Some(self.mode_refused(*mode, reason)),
            StreamEvent::TurnStopped => Some(self.turn_stopped()),
            StreamEvent::TurnEnded { error } => self.turn_ended(error.as_deref()),
        }
    }

    /// Records how a tool call came back. Returns its position, or `None` if it is not known.
    fn tool_result(&mut self, id: &str, failed: bool) -> Option<usize> {
        let position = self
            .entries
            .iter()
            .rposition(|entry| matches!(entry, Entry::Tool { id: known, .. } if known == id))?;
        let made = self.making_worktrees.remove(id).filter(|_| !failed);
        let moved = made
            .as_ref()
            .and_then(|call| self.forget_worktree(&call.folder.to_string_lossy()));
        let now = self.now;
        if let Entry::Tool {
            outcome,
            steps,
            workflow,
            worktree,
            started_seconds,
            seconds,
            ..
        } = &mut self.entries[position]
        {
            if let Some(call) = made {
                *worktree = Some(Box::new(Worktree::made(&call)));
            }
            *seconds = took(*started_seconds, now);
            *outcome = if failed {
                ToolOutcome::Failed
            } else {
                ToolOutcome::Succeeded
            };
            // A workflow whose call failed did not start.
            if failed && let Some(workflow) = workflow {
                workflow.end(WorkflowStatus::Failed);
            }
            // A subagent that is over has no step that still runs.
            for step in steps.iter_mut() {
                if step.outcome == ToolOutcome::Running {
                    step.outcome = *outcome;
                }
            }
        }

        Some(moved.map_or(position, |moved| moved.min(position)))
    }

    /// The worktree a call makes, if it is a call of `Bash` whose command does.
    fn worktree_call(&self, name: &str, input: &Value) -> Option<WorktreeCall> {
        if name != BASH_TOOL {
            return None;
        }

        worktree::of_command(input["command"].as_str()?, self.folder.as_deref())
    }

    /// Takes the worktree in the folder from the call that made it before: the folder is made
    /// anew, and its card moves to the new call (E3). Returns the position of that call.
    fn forget_worktree(&mut self, folder: &str) -> Option<usize> {
        let position = self.entries.iter().position(|entry| {
            matches!(entry, Entry::Tool { worktree: Some(known), .. } if known.folder == folder)
        })?;
        if let Entry::Tool { worktree, .. } = &mut self.entries[position] {
            *worktree = None;
        }

        Some(position)
    }

    /// The worktrees the session made, each by the id of the call it is shown at.
    pub fn worktrees(&self) -> Vec<(String, Worktree)> {
        self.entries
            .iter()
            .filter_map(|entry| match entry {
                Entry::Tool {
                    id,
                    worktree: Some(worktree),
                    ..
                } => Some((id.clone(), (**worktree).clone())),
                _ => None,
            })
            .collect()
    }

    /// Shows the worktree at the call as it is now. Returns the position of the call, or
    /// `None` if nothing changed that the card shows (spec 0034, S2) or the call has no
    /// worktree.
    pub fn show_worktree(&mut self, call: &str, now: Worktree) -> Option<usize> {
        let position = self.entries.iter().position(
            |entry| matches!(entry, Entry::Tool { id, worktree: Some(_), .. } if id == call),
        )?;
        let Entry::Tool {
            worktree: Some(shown),
            ..
        } = &mut self.entries[position]
        else {
            return None;
        };
        if shown.shows_the_same_as(&now) {
            return None;
        }
        **shown = now;

        Some(position)
    }

    /// Puts the summary into the notice that the conversation was compacted. Returns its
    /// position. Without such a notice since the user's last message the text is something
    /// else Claude Code inserted, and is dropped.
    fn compact_summary(&mut self, text: &str) -> Option<usize> {
        let position = self.entries.iter().rposition(|entry| {
            matches!(
                entry,
                Entry::User { .. }
                    | Entry::Notice {
                        notice: Notice::Compacted { .. }
                    }
            )
        })?;
        let Entry::Notice {
            notice: Notice::Compacted { summary },
        } = &mut self.entries[position]
        else {
            return None;
        };
        if summary.is_some() {
            return None;
        }
        *summary = Some(text.to_string());

        Some(position)
    }

    /// Notes what changed while the Bash command of a tool call ran. Returns its position.
    fn files_changed(&mut self, call: &str, found: &BashChanges) -> Option<usize> {
        let position = self
            .entries
            .iter()
            .rposition(|entry| matches!(entry, Entry::Tool { id, .. } if id == call))?;
        if let Entry::Tool { changes, .. } = &mut self.entries[position] {
            *changes = Some(found.clone());
        }

        Some(position)
    }

    /// The subagent of a call used tokens. Returns the position of the call if it changed.
    /// A workflow keeps its own sums.
    fn agent_tokens(&mut self, call: &str, used: u32) -> Option<usize> {
        let position = self.entries.iter().rposition(
            |entry| matches!(entry, Entry::Tool { id, workflow: None, .. } if id == call),
        )?;
        if let Entry::Tool { tokens, .. } = &mut self.entries[position] {
            if *tokens == Some(used) {
                return None;
            }
            *tokens = Some(used);
        }

        Some(position)
    }

    /// Settles what was still running and says why the turn failed, if it did. Returns the
    /// position of the first entry that changed.
    fn turn_ended(&mut self, error: Option<&str>) -> Option<usize> {
        let changed = self.settle(ToolOutcome::Succeeded);
        let notice = error.map(|reason| Notice::turn_failed(reason.to_string()));
        // A reason that is only the last answer again tells nothing new: the answer is there
        // already. Seen 2026-12-16 after an answer that had ended well. Logging in again is told
        // even so, as it comes with the command that does it.
        let added = notice
            .filter(|notice| {
                !matches!(notice, Notice::TurnFailed { reason } if self.is_last_answer(reason))
            })
            .map(|notice| self.push(Entry::Notice { notice }));

        changed.or(added)
    }

    /// Whether the text is that of the last answer, apart from space around it.
    fn is_last_answer(&self, text: &str) -> bool {
        self.entries.iter().rev().find_map(|entry| match entry {
            Entry::Assistant { text: answer, .. } => Some(answer.trim() == text.trim()),
            _ => None,
        }) == Some(true)
    }

    /// Says that Claude Code did not change to the permission mode. Returns the position.
    fn mode_refused(&mut self, mode: PermissionMode, reason: &str) -> usize {
        self.push(Entry::Notice {
            notice: Notice::ModeRefused {
                mode,
                reason: reason.to_string(),
            },
        })
    }

    /// Records how the user decided a request for a permission. Returns its position, or
    /// `None` if there is no such open request.
    pub fn decide(&mut self, id: &str, allowed: bool) -> Option<usize> {
        let position = self.entries.iter().position(|entry| {
            matches!(entry, Entry::Permission { request_id, decision: Decision::Open, .. } if request_id == id)
        })?;
        if let Entry::Permission { decision, .. } = &mut self.entries[position] {
            *decision = if allowed {
                Decision::Allowed
            } else {
                Decision::Denied
            };
        }

        Some(position)
    }

    /// Records the user's answers to a set of questions. Returns its position, or `None` if
    /// there is no such open set, or if the number of answers is not that of the questions.
    pub fn answer(&mut self, id: &str, answers: &[String]) -> Option<usize> {
        let position = self.entries.iter().position(|entry| {
            matches!(entry, Entry::Question { request_id, answer: Answer::Open, questions }
                if request_id == id && questions.len() == answers.len())
        })?;
        if let Entry::Question { answer, .. } = &mut self.entries[position] {
            *answer = Answer::Given {
                answers: answers.to_vec(),
            };
        }

        Some(position)
    }

    /// Whether a request still waits for the user.
    pub fn has_open_request(&self) -> bool {
        self.entries.iter().any(|entry| {
            matches!(
                entry,
                Entry::Permission {
                    decision: Decision::Open,
                    ..
                } | Entry::Question {
                    answer: Answer::Open,
                    ..
                }
            )
        })
    }

    /// Requests that still wait for the user can no longer be answered: the process that
    /// asked is gone. Returns the first position that changed.
    pub fn drop_open_requests(&mut self) -> Option<usize> {
        let mut first = None;

        for (position, entry) in self.entries.iter_mut().enumerate() {
            let changed = match entry {
                Entry::Permission { decision, .. } if *decision == Decision::Open => {
                    *decision = Decision::Dropped;
                    true
                }
                Entry::Question { answer, .. } if *answer == Answer::Open => {
                    *answer = Answer::Dropped;
                    true
                }
                _ => false,
            };

            if changed && first.is_none() {
                first = Some(position);
            }
        }

        first
    }

    /// A subagent began: the tool call that started it now names it. Returns the position
    /// of that call, or `None` if the work is no subagent or its call is not known.
    fn task_started(&mut self, started: &BackgroundTask) -> Option<usize> {
        if started.kind != SUBAGENT_TASK {
            return None;
        }
        let call = started.tool_use_id.as_deref()?;
        let position = self
            .entries
            .iter()
            .rposition(|entry| matches!(entry, Entry::Tool { id, .. } if id == call))?;
        if let Entry::Tool { task, .. } = &mut self.entries[position] {
            *task = Some(started.id.clone());
        }

        Some(position)
    }

    /// A subagent is over: its tool call names it no longer. Returns the position of that
    /// call, or `None` if no call names it.
    fn task_ended(&mut self, id: &str) -> Option<usize> {
        let position = self.entries.iter().rposition(
            |entry| matches!(entry, Entry::Tool { task: Some(known), .. } if known == id),
        )?;
        if let Entry::Tool { task, .. } = &mut self.entries[position] {
            *task = None;
        }

        Some(position)
    }

    /// No subagent runs any more, e.g. because the process is gone. Returns the first
    /// position that changed.
    pub fn forget_tasks(&mut self) -> Option<usize> {
        let mut first = None;

        for (position, entry) in self.entries.iter_mut().enumerate() {
            if let Entry::Tool { task, .. } = entry
                && task.take().is_some()
            {
                first.get_or_insert(position);
            }
            // A workflow ends with the process that ran it.
            if let Entry::Tool {
                workflow: Some(workflow),
                ..
            } = entry
                && workflow.is_running()
            {
                workflow.end(WorkflowStatus::Stopped);
                first.get_or_insert(position);
            }
        }

        first
    }

    /// The user stopped the turn: what was still running did not get to its end.
    fn turn_stopped(&mut self) -> usize {
        let changed = self.settle(ToolOutcome::Failed);
        let added = self.push(Entry::Notice {
            notice: Notice::TurnStopped,
        });

        changed.unwrap_or(added)
    }

    /// Takes in what a subagent did, at the tool call that started it. Returns the position
    /// of that call, or `None` if it is not known or nothing changed.
    fn apply_step(&mut self, agent: &str, event: &StreamEvent) -> Option<usize> {
        let position = self
            .entries
            .iter()
            .rposition(|entry| matches!(entry, Entry::Tool { id, .. } if id == agent))?;
        let Entry::Tool { steps, .. } = &mut self.entries[position] else {
            return None;
        };

        if !take_step(steps, event) {
            return None;
        }
        if steps.len() > MOST_STEPS {
            let beyond = steps.len() - MOST_STEPS;
            steps.drain(..beyond);
        }

        Some(position)
    }

    /// Takes in what a line says about a workflow, at the call of `Workflow` that started it:
    /// found by the call's id or by the workflow's task. Returns the position of that call, or `None` if
    /// the conversation does not have it.
    fn take_workflow(&mut self, report: &WorkflowReport) -> Option<usize> {
        let position = self.entries.iter().rposition(|entry| {
            let Entry::Tool { id, workflow, .. } = entry else {
                return false;
            };
            let Some(workflow) = workflow else {
                return false;
            };
            let by_call = report.call.as_deref() == Some(id.as_str());
            let by_task = report.task.is_some() && workflow.task_id == report.task;
            by_call || by_task
        })?;
        let Entry::Tool {
            workflow: Some(workflow),
            ..
        } = &mut self.entries[position]
        else {
            return None;
        };
        workflow.take(report);

        Some(position)
    }

    /// The workflow a tool call started, if it started one.
    pub fn workflow_of(&self, tool_id: &str) -> Option<&Workflow> {
        self.entries.iter().rev().find_map(|entry| match entry {
            Entry::Tool { id, workflow, .. } if id == tool_id => workflow.as_deref(),
            _ => None,
        })
    }

    /// Nothing more will come for what is still open: an answer that was being written is as
    /// long as it got, and tool calls without a result get `open_tools` as outcome (unless
    /// that is `Running`, which leaves them). Returns the first position that changed.
    pub fn settle(&mut self, open_tools: ToolOutcome) -> Option<usize> {
        let mut first = None;
        let now = self.now;

        for (position, entry) in self.entries.iter_mut().enumerate() {
            let changed = match entry {
                Entry::Assistant { streaming, .. } if *streaming => {
                    *streaming = false;
                    true
                }
                Entry::Tool {
                    outcome,
                    steps,
                    started_seconds,
                    seconds,
                    ..
                } if *outcome == ToolOutcome::Running && open_tools != ToolOutcome::Running => {
                    *outcome = open_tools;
                    *seconds = took(*started_seconds, now);
                    for step in steps.iter_mut() {
                        if step.outcome == ToolOutcome::Running {
                            step.outcome = open_tools;
                        }
                    }
                    true
                }
                _ => false,
            };

            if changed && first.is_none() {
                first = Some(position);
            }
        }

        first
    }
}

/// How long a call took that began at `started` and is over at `now`, if both are known.
fn took(started: Option<u32>, now: Option<u32>) -> Option<u32> {
    Some(now?.saturating_sub(started?))
}

/// Takes in what a subagent did into its steps: a tool it called, a text it wrote, or how a
/// tool call of it came back. `false` if the event is none of these or names no known step.
pub(crate) fn take_step(steps: &mut Vec<Step>, event: &StreamEvent) -> bool {
    match event {
        StreamEvent::ToolUse { id, name, input } => steps.push(Step {
            id: id.clone(),
            name: Some(name.clone()),
            summary: tool_summary(input),
            outcome: ToolOutcome::Running,
        }),
        StreamEvent::Text(text) => steps.push(Step {
            id: String::new(),
            name: None,
            summary: text.trim().chars().take(STEP_TEXT_LENGTH).collect(),
            outcome: ToolOutcome::Succeeded,
        }),
        StreamEvent::ToolResult { id, failed } => {
            let Some(step) = steps.iter_mut().rfind(|step| step.id == *id) else {
                return false;
            };
            step.outcome = if *failed {
                ToolOutcome::Failed
            } else {
                ToolOutcome::Succeeded
            };
        }
        _ => return false,
    }

    true
}

/// The questions of a request, if it is Claude's tool for asking the user and its input has
/// the expected shape. Otherwise the request is shown as a plain permission.
pub(crate) fn questions(tool: &str, input: &Value) -> Option<Vec<Question>> {
    if tool != "AskUserQuestion" {
        return None;
    }

    let questions: Vec<Question> = input["questions"]
        .as_array()?
        .iter()
        .map(|question| {
            let options = question["options"]
                .as_array()?
                .iter()
                .map(|option| {
                    Some(QuestionOption {
                        label: option["label"].as_str()?.to_string(),
                        description: option["description"]
                            .as_str()
                            .unwrap_or_default()
                            .to_string(),
                        preview: option["preview"]
                            .as_str()
                            .filter(|preview| !preview.trim().is_empty())
                            .map(str::to_string),
                    })
                })
                .collect::<Option<Vec<_>>>()?;

            Some(Question {
                question: question["question"].as_str()?.to_string(),
                header: question["header"].as_str().unwrap_or_default().to_string(),
                options,
                multi_select: question["multiSelect"] == true,
            })
        })
        .collect::<Option<Vec<_>>>()?;

    (!questions.is_empty()).then_some(questions)
}

/// The main thing of a tool's input, as one line: the command, the file, the pattern. For a
/// skill its name and what it was given.
pub(crate) fn tool_summary(input: &Value) -> String {
    const MAIN_FIELDS: [&str; 8] = [
        "command",
        "file_path",
        "path",
        "pattern",
        "url",
        "query",
        "description",
        "prompt",
    ];

    let skill = input["skill"]
        .as_str()
        .map(|name| format!("{name} {}", input["args"].as_str().unwrap_or_default()));
    let text = skill.as_deref().unwrap_or_else(|| {
        MAIN_FIELDS
            .iter()
            .find_map(|field| input[*field].as_str())
            .unwrap_or_default()
    });
    let one_line = text.split_whitespace().collect::<Vec<_>>().join(" ");

    if one_line.chars().count() <= TOOL_SUMMARY_LENGTH {
        return one_line;
    }

    let mut shortened: String = one_line.chars().take(TOOL_SUMMARY_LENGTH - 1).collect();
    shortened.push('…');
    shortened
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn delta(text: &str) -> StreamEvent {
        StreamEvent::TextDelta(text.to_string())
    }

    fn text(text: &str) -> StreamEvent {
        StreamEvent::Text(text.to_string())
    }

    fn tool(id: &str, input: Value) -> StreamEvent {
        StreamEvent::ToolUse {
            id: id.to_string(),
            name: "Bash".to_string(),
            input,
        }
    }

    fn assistant(text: &str, streaming: bool) -> Entry {
        Entry::Assistant {
            text: text.to_string(),
            streaming,
        }
    }

    fn outcome(conversation: &Conversation, position: usize) -> ToolOutcome {
        match &conversation.entries()[position] {
            Entry::Tool { outcome, .. } => *outcome,
            other => panic!("not a tool: {other:?}"),
        }
    }

    fn result(id: &str, failed: bool) -> StreamEvent {
        StreamEvent::ToolResult {
            id: id.to_string(),
            failed,
        }
    }

    fn worktree_folders(conversation: &Conversation) -> Vec<(String, String)> {
        conversation
            .worktrees()
            .into_iter()
            .map(|(id, worktree)| (id, worktree.folder))
            .collect()
    }

    #[test]
    fn a_call_that_makes_a_worktree_carries_it_once_it_succeeded() {
        let mut conversation = Conversation::in_folder(Path::new("/work"));
        conversation.apply(&tool(
            "t1",
            json!({"command": "git worktree add wt origin/x"}),
        ));

        assert_eq!(conversation.worktrees(), []);

        let position = conversation.apply(&result("t1", false));

        assert_eq!(position, Some(0));
        let worktrees = conversation.worktrees();
        assert_eq!(worktrees.len(), 1);
        assert_eq!(worktrees[0].1.folder, "/work/wt");
        assert_eq!(worktrees[0].1.start.as_deref(), Some("origin/x"));
        assert_eq!(worktrees[0].1.read_seconds, None);
    }

    #[test]
    fn a_call_that_failed_makes_no_worktree() {
        let mut conversation = Conversation::default();
        conversation.apply(&tool("t1", json!({"command": "git worktree add /tmp/wt"})));

        conversation.apply(&result("t1", true));

        assert_eq!(conversation.worktrees(), []);
    }

    #[test]
    fn each_worktree_stands_at_its_call_and_the_same_folder_at_the_last_one() {
        let mut conversation = Conversation::default();
        for (id, folder) in [("t1", "/tmp/a"), ("t2", "/tmp/b"), ("t3", "/tmp/a/")] {
            let command = format!("git worktree add {folder}");
            conversation.apply(&tool(id, json!({ "command": command })));
            conversation.apply(&result(id, false));
        }

        assert_eq!(
            worktree_folders(&conversation),
            [
                ("t2".to_string(), "/tmp/b".to_string()),
                ("t3".to_string(), "/tmp/a".to_string()),
            ]
        );
    }

    #[test]
    fn a_worktree_is_shown_anew_only_if_the_card_changes() {
        let mut conversation = Conversation::default();
        conversation.apply(&tool("t0", json!({"command": "ls"})));
        conversation.apply(&tool("t1", json!({"command": "git worktree add /tmp/a"})));
        conversation.apply(&result("t1", false));
        let (_, made) = conversation.worktrees().remove(0);
        let read = Worktree {
            read_seconds: Some(100),
            ..made
        };

        assert_eq!(conversation.show_worktree("t1", read.clone()), Some(1));
        let later = Worktree {
            read_seconds: Some(200),
            ..read.clone()
        };
        assert_eq!(conversation.show_worktree("t1", later), None);
        assert_eq!(conversation.show_worktree("t0", read), None);
    }

    #[test]
    fn a_call_of_workflow_carries_its_workflow_and_is_named_after_it() {
        let mut conversation = Conversation::default();
        conversation.apply(&StreamEvent::ToolUse {
            id: "t1".to_string(),
            name: "Workflow".to_string(),
            input: json!({"script": "export const meta = { name: 'probe', description: 'Zwei' }"}),
        });
        conversation.apply(&tool("t2", json!({"command": "ls"})));

        let position = conversation.apply(&StreamEvent::Workflow(WorkflowReport {
            call: Some("t1".to_string()),
            task: Some("w7".to_string()),
            ..WorkflowReport::default()
        }));
        let by_task = conversation.apply(&StreamEvent::Workflow(WorkflowReport {
            task: Some("w7".to_string()),
            status: Some(WorkflowStatus::Failed),
            ..WorkflowReport::default()
        }));

        assert_eq!(position, Some(0));
        assert_eq!(by_task, Some(0));
        assert!(
            matches!(&conversation.entries()[0], Entry::Tool { summary, .. } if summary == "probe")
        );
        assert_eq!(
            conversation
                .workflow_of("t1")
                .map(|workflow| workflow.status),
            Some(WorkflowStatus::Failed)
        );
        assert_eq!(conversation.workflow_of("t2"), None);
    }

    #[test]
    fn a_workflow_ends_with_the_process_that_ran_it() {
        let mut conversation = Conversation::default();
        conversation.apply(&StreamEvent::ToolUse {
            id: "t1".to_string(),
            name: "Workflow".to_string(),
            input: json!({"name": "probe"}),
        });

        assert_eq!(conversation.forget_tasks(), Some(0));
        assert_eq!(
            conversation
                .workflow_of("t1")
                .map(|workflow| workflow.status),
            Some(WorkflowStatus::Stopped)
        );
        assert_eq!(conversation.forget_tasks(), None);
    }

    #[test]
    fn a_skill_is_named_with_what_it_was_given() {
        assert_eq!(
            tool_summary(&json!({"skill": "esdb:ping", "args": "http://localhost:3000\nbitte"})),
            "esdb:ping http://localhost:3000 bitte"
        );
        assert_eq!(tool_summary(&json!({"skill": "release"})), "release");
    }

    #[test]
    fn an_answer_grows_piece_by_piece_and_ends_with_the_finished_text() {
        let mut conversation = Conversation::default();

        assert_eq!(conversation.apply(&delta("Hel")), Some(0));
        assert_eq!(conversation.apply(&delta("lo")), Some(0));
        assert_eq!(conversation.entries(), [assistant("Hello", true)]);

        assert_eq!(conversation.apply(&text("Hello.")), Some(0));
        assert_eq!(conversation.entries(), [assistant("Hello.", false)]);
    }

    #[test]
    fn a_finished_text_without_pieces_before_it_is_its_own_entry() {
        let mut conversation = Conversation::default();
        conversation.apply(&text("One."));

        assert_eq!(conversation.apply(&text("Two.")), Some(1));
        assert_eq!(conversation.apply(&delta("Thr")), Some(2));

        assert_eq!(
            conversation.entries(),
            [
                assistant("One.", false),
                assistant("Two.", false),
                assistant("Thr", true)
            ]
        );
    }

    #[test]
    fn a_tool_call_is_one_line_with_the_main_thing_of_its_input() {
        let mut conversation = Conversation::default();

        conversation.apply(&tool(
            "t1",
            json!({"command": "ls  -la\n/tmp", "description": "List"}),
        ));
        conversation.apply(&tool("t2", json!({"file_path": "/a/b.rs"})));
        conversation.apply(&tool("t3", json!({"count": 3})));

        let summaries: Vec<&str> = conversation
            .entries()
            .iter()
            .map(|entry| match entry {
                Entry::Tool { summary, .. } => summary.as_str(),
                _ => "",
            })
            .collect();
        assert_eq!(summaries, ["ls -la /tmp", "/a/b.rs", ""]);
    }

    #[test]
    fn a_subagent_call_keeps_the_tokens_it_used_last() {
        let mut conversation = Conversation::default();
        conversation.apply(&tool("t1", json!({"description": "Prüfen"})));
        conversation.apply(&tool("t2", json!({"command": "ls"})));

        let changed = conversation.apply(&StreamEvent::AgentTokens {
            id: "t1".to_string(),
            tokens: 1200,
        });
        let again = conversation.apply(&StreamEvent::AgentTokens {
            id: "t1".to_string(),
            tokens: 1200,
        });
        conversation.apply(&StreamEvent::AgentTokens {
            id: "t1".to_string(),
            tokens: 3400,
        });

        assert_eq!(changed, Some(0));
        assert_eq!(again, None);
        assert!(matches!(
            conversation.entries()[0],
            Entry::Tool {
                tokens: Some(3400),
                started_seconds: None,
                seconds: None,
                ..
            }
        ));
        assert!(matches!(
            conversation.entries()[1],
            Entry::Tool { tokens: None, .. }
        ));
    }

    #[test]
    fn a_bash_call_keeps_what_changed_while_it_ran() {
        let found = BashChanges {
            files: Vec::new(),
            more: 3,
        };
        let mut conversation = Conversation::default();
        conversation.apply(&tool("t1", json!({"command": "make"})));
        conversation.apply(&tool("t2", json!({"command": "ls"})));

        let position = conversation.apply(&StreamEvent::FilesChanged {
            id: "t1".to_string(),
            changes: found.clone(),
        });

        assert_eq!(position, Some(0));
        assert!(matches!(&conversation.entries()[0],
            Entry::Tool { changes, .. } if *changes == Some(found)));
        assert!(matches!(
            &conversation.entries()[1],
            Entry::Tool { changes: None, .. }
        ));
    }

    #[test]
    fn a_call_that_writes_a_page_names_it_in_full() {
        let path = format!("/work/{}/index.html", "deep/".repeat(60));
        let mut conversation = Conversation::default();

        conversation.apply(&StreamEvent::ToolUse {
            id: "t1".to_string(),
            name: "Write".to_string(),
            input: json!({ "file_path": path, "content": "<p>Hi</p>" }),
        });
        conversation.apply(&tool("t2", json!({ "command": "cat index.html" })));

        let pages: Vec<_> = conversation
            .entries()
            .iter()
            .map(|entry| match entry {
                Entry::Tool { page, .. } => page.clone(),
                _ => None,
            })
            .collect();
        assert_eq!(pages, [Some(path), None]);
    }

    fn times(conversation: &Conversation, position: usize) -> (Option<u32>, Option<u32>) {
        match &conversation.entries()[position] {
            Entry::Tool {
                started_seconds,
                seconds,
                ..
            } => (*started_seconds, *seconds),
            other => panic!("not a tool: {other:?}"),
        }
    }

    #[test]
    fn a_call_says_when_it_began_and_how_long_it_took() {
        let mut conversation = Conversation::default();

        conversation.at(Some(100));
        conversation.apply(&tool("t1", json!({ "command": "sleep 7" })));
        assert_eq!(times(&conversation, 0), (Some(100), None));

        conversation.at(Some(107));
        conversation.apply(&result("t1", false));
        assert_eq!(times(&conversation, 0), (Some(100), Some(7)));
    }

    #[test]
    fn a_call_that_is_cut_off_took_until_then_and_one_without_a_time_says_nothing() {
        let mut conversation = Conversation::default();

        conversation.apply(&tool("t1", json!({ "command": "ls" })));
        conversation.apply(&result("t1", false));
        conversation.at(Some(200));
        conversation.apply(&tool("t2", json!({ "command": "sleep 60" })));
        conversation.at(Some(215));
        conversation.settle(ToolOutcome::Failed);

        assert_eq!(times(&conversation, 0), (None, None));
        assert_eq!(times(&conversation, 1), (Some(200), Some(15)));
    }

    #[test]
    fn a_call_on_a_picture_names_it() {
        let mut conversation = Conversation::default();

        conversation.apply(&tool("t1", json!({ "command": "ls" })));
        conversation.apply(&StreamEvent::ToolUse {
            id: "t2".to_string(),
            name: "Read".to_string(),
            input: json!({ "file_path": "/work/shot.png" }),
        });

        assert_eq!(conversation.picture_of("t1"), None);
        assert_eq!(
            conversation.picture_of("t2"),
            Some(&PictureFile {
                path: "/work/shot.png".to_string(),
                written: false
            })
        );
    }

    #[test]
    fn a_long_tool_input_is_shortened() {
        let mut conversation = Conversation::default();

        conversation.apply(&tool("t1", json!({"command": "x".repeat(500)})));

        let Entry::Tool { summary, .. } = &conversation.entries()[0] else {
            panic!()
        };
        assert_eq!(summary.chars().count(), TOOL_SUMMARY_LENGTH);
        assert!(summary.ends_with('…'));
    }

    #[test]
    fn a_tool_call_runs_until_its_result_says_how_it_went() {
        let mut conversation = Conversation::default();
        conversation.apply(&tool("t1", json!({})));
        conversation.apply(&tool("t2", json!({})));
        assert_eq!(outcome(&conversation, 0), ToolOutcome::Running);

        let first = conversation.apply(&StreamEvent::ToolResult {
            id: "t1".to_string(),
            failed: false,
        });
        let second = conversation.apply(&StreamEvent::ToolResult {
            id: "t2".to_string(),
            failed: true,
        });

        assert_eq!((first, second), (Some(0), Some(1)));
        assert_eq!(outcome(&conversation, 0), ToolOutcome::Succeeded);
        assert_eq!(outcome(&conversation, 1), ToolOutcome::Failed);
    }

    #[test]
    fn a_result_for_an_unknown_tool_call_changes_nothing() {
        let mut conversation = Conversation::default();

        let changed = conversation.apply(&StreamEvent::ToolResult {
            id: "t9".to_string(),
            failed: false,
        });

        assert_eq!(changed, None);
    }

    #[test]
    fn a_tool_call_closes_the_answer_that_was_being_written() {
        let mut conversation = Conversation::default();
        conversation.apply(&delta("Let me look"));

        assert_eq!(conversation.apply(&tool("t1", json!({}))), Some(0));

        assert_eq!(conversation.entries()[0], assistant("Let me look", false));
    }

    #[test]
    fn the_end_of_a_turn_closes_what_is_open() {
        let mut conversation = Conversation::default();
        conversation.apply(&tool("t1", json!({})));
        conversation.apply(&delta("Half an ans"));

        assert_eq!(
            conversation.apply(&StreamEvent::TurnEnded { error: None }),
            Some(0)
        );

        assert_eq!(outcome(&conversation, 0), ToolOutcome::Succeeded);
        assert_eq!(conversation.entries()[1], assistant("Half an ans", false));
    }

    #[test]
    fn a_turn_that_ends_well_with_nothing_open_changes_nothing() {
        let mut conversation = Conversation::default();
        conversation.apply(&text("Done."));

        assert_eq!(
            conversation.apply(&StreamEvent::TurnEnded { error: None }),
            None
        );
    }

    fn of_subagent(event: StreamEvent) -> StreamEvent {
        StreamEvent::Subagent {
            agent: "agent-1".to_string(),
            event: Box::new(event),
        }
    }

    fn steps_of(conversation: &Conversation, position: usize) -> Vec<Step> {
        match &conversation.entries()[position] {
            Entry::Tool { steps, .. } => steps.clone(),
            other => panic!("expected a tool, got {other:?}"),
        }
    }

    fn with_agent() -> Conversation {
        let mut conversation = Conversation::default();
        conversation.apply(&StreamEvent::ToolUse {
            id: "agent-1".to_string(),
            name: "Agent".to_string(),
            input: json!({"description": "Count the lines"}),
        });
        conversation
    }

    fn started(id: &str, kind: &str, call: Option<&str>) -> StreamEvent {
        StreamEvent::TaskStarted(BackgroundTask {
            id: id.to_string(),
            description: "Count the lines".to_string(),
            kind: kind.to_string(),
            backgrounded: false,
            tool_use_id: call.map(str::to_string),
        })
    }

    fn ended(id: &str) -> StreamEvent {
        StreamEvent::TaskChanged {
            id: id.to_string(),
            backgrounded: None,
            ended: true,
        }
    }

    fn task_of(conversation: &Conversation, position: usize) -> Option<String> {
        match &conversation.entries()[position] {
            Entry::Tool { task, .. } => task.clone(),
            other => panic!("expected a tool, got {other:?}"),
        }
    }

    #[test]
    fn a_call_names_the_subagent_it_started_while_that_runs() {
        let mut conversation = with_agent();

        let at_start = conversation.apply(&started("a1", "local_agent", Some("agent-1")));
        let running = task_of(&conversation, 0);
        // Going to the background does not end it.
        let moved = conversation.apply(&StreamEvent::TaskChanged {
            id: "a1".to_string(),
            backgrounded: Some(true),
            ended: false,
        });
        let still = task_of(&conversation, 0);
        let at_end = conversation.apply(&ended("a1"));

        assert_eq!(at_start, Some(0));
        assert_eq!(running, Some("a1".to_string()));
        assert_eq!(moved, None);
        assert_eq!(still, Some("a1".to_string()));
        assert_eq!(at_end, Some(0));
        assert_eq!(task_of(&conversation, 0), None);
    }

    #[test]
    fn a_subagent_outlives_the_result_of_its_call_and_the_end_of_the_turn() {
        // One that runs in the background: its call comes back at once.
        let mut conversation = with_agent();
        conversation.apply(&started("a1", "local_agent", Some("agent-1")));

        conversation.apply(&StreamEvent::ToolResult {
            id: "agent-1".to_string(),
            failed: false,
        });
        conversation.apply(&StreamEvent::TurnEnded { error: None });

        assert_eq!(task_of(&conversation, 0), Some("a1".to_string()));
    }

    #[test]
    fn other_work_beside_the_turn_is_not_named_at_a_call() {
        let mut conversation = with_agent();

        let shell = conversation.apply(&started("b1", "local_bash", Some("agent-1")));
        let unnamed = conversation.apply(&started("a1", "local_agent", None));
        let unknown = conversation.apply(&started("a2", "local_agent", Some("agent-9")));
        let never_started = conversation.apply(&ended("a3"));

        assert_eq!([shell, unnamed, unknown, never_started], [None; 4]);
        assert_eq!(task_of(&conversation, 0), None);
    }

    #[test]
    fn all_subagents_are_forgotten_at_once() {
        let mut conversation = Conversation::default();
        conversation.apply(&text("First."));
        conversation.apply(&tool("agent-1", json!({})));
        conversation.apply(&started("a1", "local_agent", Some("agent-1")));

        let first = conversation.forget_tasks();
        let again = conversation.forget_tasks();

        assert_eq!(first, Some(1));
        assert_eq!(again, None);
        assert_eq!(task_of(&conversation, 1), None);
    }

    #[test]
    fn what_a_subagent_does_is_kept_at_the_call_that_started_it() {
        let mut conversation = with_agent();

        let changed = conversation.apply(&of_subagent(StreamEvent::ToolUse {
            id: "t9".to_string(),
            name: "Bash".to_string(),
            input: json!({"command": "wc -l a.txt"}),
        }));
        conversation.apply(&of_subagent(StreamEvent::Text(
            "  Three lines. ".to_string(),
        )));

        assert_eq!(changed, Some(0));
        assert_eq!(conversation.entries().len(), 1);
        let steps = steps_of(&conversation, 0);
        assert_eq!(steps[0].name.as_deref(), Some("Bash"));
        assert_eq!(steps[0].summary, "wc -l a.txt");
        assert_eq!(steps[0].outcome, ToolOutcome::Running);
        assert_eq!(steps[1].name, None);
        assert_eq!(steps[1].summary, "Three lines.");
    }

    #[test]
    fn a_step_of_a_subagent_gets_its_outcome_and_none_runs_on_after_the_subagent() {
        let mut conversation = with_agent();
        for id in ["t8", "t9"] {
            conversation.apply(&of_subagent(StreamEvent::ToolUse {
                id: id.to_string(),
                name: "Bash".to_string(),
                input: json!({"command": "ls"}),
            }));
        }

        conversation.apply(&of_subagent(StreamEvent::ToolResult {
            id: "t8".to_string(),
            failed: true,
        }));
        conversation.apply(&StreamEvent::ToolResult {
            id: "agent-1".to_string(),
            failed: false,
        });

        let steps = steps_of(&conversation, 0);
        assert_eq!(steps[0].outcome, ToolOutcome::Failed);
        assert_eq!(steps[1].outcome, ToolOutcome::Succeeded);
    }

    #[test]
    fn only_the_last_steps_of_a_busy_subagent_are_kept() {
        let mut conversation = with_agent();

        for number in 0..=MOST_STEPS {
            conversation.apply(&of_subagent(StreamEvent::Text(format!("Step {number}"))));
        }

        let steps = steps_of(&conversation, 0);
        assert_eq!(steps.len(), MOST_STEPS);
        assert_eq!(steps[0].summary, "Step 1");
    }

    #[test]
    fn a_step_of_a_subagent_nobody_started_changes_nothing() {
        let mut conversation = Conversation::default();

        let changed = conversation.apply(&of_subagent(StreamEvent::Text("Hi".to_string())));

        assert_eq!(changed, None);
    }

    #[test]
    fn a_refused_permission_mode_leaves_a_notice() {
        let mut conversation = Conversation::default();

        let changed = conversation.apply(&StreamEvent::ModeRefused {
            mode: PermissionMode::Auto,
            reason: "not for this model".to_string(),
        });

        assert_eq!(changed, Some(0));
        assert_eq!(
            conversation.entries()[0],
            Entry::Notice {
                notice: Notice::ModeRefused {
                    mode: PermissionMode::Auto,
                    reason: "not for this model".to_string(),
                }
            }
        );
    }

    #[test]
    fn the_notice_of_a_compacted_conversation_takes_its_summary_once() {
        let mut conversation = Conversation::default();
        let summary = |text: &str| StreamEvent::CompactSummary(text.to_string());

        assert_eq!(conversation.apply(&summary("too early")), None);
        conversation.apply(&StreamEvent::Compacted);
        assert_eq!(conversation.apply(&summary("so far")), Some(0));
        assert_eq!(conversation.apply(&summary("something else")), None);

        assert_eq!(
            conversation.entries(),
            [Entry::Notice {
                notice: Notice::Compacted {
                    summary: Some("so far".to_string())
                }
            }]
        );
    }

    #[test]
    fn a_compacted_conversation_leaves_a_notice() {
        let mut conversation = Conversation::default();

        let changed = conversation.apply(&StreamEvent::Compacted);

        assert_eq!(changed, Some(0));
        assert_eq!(
            conversation.entries()[0],
            Entry::Notice {
                notice: Notice::Compacted { summary: None }
            }
        );
    }

    #[test]
    fn a_failure_that_only_repeats_the_last_answer_leaves_no_notice() {
        let mut conversation = Conversation::default();
        conversation.apply(&text("Here is the plan.\n\nWhich one?"));

        let changed = conversation.apply(&StreamEvent::TurnEnded {
            error: Some("Here is the plan.\n\nWhich one?\n".to_string()),
        });

        assert_eq!(changed, None);
        assert_eq!(conversation.entries().len(), 1);
    }

    #[test]
    fn a_failure_that_repeats_the_last_answer_still_asks_to_log_in() {
        let expired = "OAuth token has expired";
        let mut conversation = Conversation::default();
        conversation.apply(&text(expired));

        conversation.apply(&StreamEvent::TurnEnded {
            error: Some(expired.to_string()),
        });

        assert!(matches!(
            conversation.entries().last(),
            Some(Entry::Notice {
                notice: Notice::LoginNeeded { .. }
            })
        ));
    }

    #[test]
    fn a_turn_that_fails_leaves_a_notice() {
        let mut conversation = Conversation::default();
        conversation.apply(&text("Trying."));

        let expired = "Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again";
        let mut logged_out = Conversation::default();
        logged_out.apply(&StreamEvent::TurnEnded {
            error: Some(expired.to_string()),
        });
        assert_eq!(
            logged_out.entries()[0],
            Entry::Notice {
                notice: Notice::LoginNeeded {
                    reason: expired.to_string(),
                    command: "claude auth login".to_string(),
                }
            }
        );
        assert_eq!(
            on_config_folder(
                logged_out.entries().to_vec(),
                Path::new("/home/me/.claude-work")
            ),
            vec![Entry::Notice {
                notice: Notice::LoginNeeded {
                    reason: expired.to_string(),
                    command: "CLAUDE_CONFIG_DIR='/home/me/.claude-work' claude auth login"
                        .to_string(),
                }
            }]
        );
        for reason in [
            "API Error: 401 {\"type\":\"error\",\"error\":{\"type\":\"authentication_error\"}}",
            "Invalid API key · Please run /login",
            "OAuth token has expired",
        ] {
            assert!(
                matches!(
                    Notice::turn_failed(reason.to_string()),
                    Notice::LoginNeeded { .. }
                ),
                "{reason}"
            );
        }

        let changed = conversation.apply(&StreamEvent::TurnEnded {
            error: Some("Limit".to_string()),
        });

        assert_eq!(changed, Some(1));
        assert_eq!(
            conversation.entries()[1],
            Entry::Notice {
                notice: Notice::TurnFailed {
                    reason: "Limit".to_string()
                }
            }
        );
    }

    fn request(id: &str, tool: &str, input: Value) -> StreamEvent {
        StreamEvent::Request {
            request_id: id.to_string(),
            tool: tool.to_string(),
            input,
        }
    }

    fn ask(id: &str) -> StreamEvent {
        request(
            id,
            "AskUserQuestion",
            json!({"questions": [
                {"question": "Which one?", "header": "Choice", "multiSelect": false,
                 "options": [{"label": "A", "description": "the first"}, {"label": "B", "description": "the second"}]},
                {"question": "Which ones?", "header": "Many", "multiSelect": true,
                 "options": [{"label": "X", "description": "", "preview": "x = 1"}, {"label": "Y", "preview": " "}]},
            ]}),
        )
    }

    #[test]
    fn a_request_for_a_permission_waits_for_the_users_decision() {
        let mut conversation = Conversation::default();

        conversation.apply(&request("r1", "Bash", json!({"command": "rm -rf build"})));

        assert_eq!(
            conversation.entries(),
            [Entry::Permission {
                request_id: "r1".to_string(),
                tool: "Bash".to_string(),
                summary: "rm -rf build".to_string(),
                decision: Decision::Open,
            }]
        );
        assert!(conversation.has_open_request());
    }

    #[test]
    fn a_decision_is_recorded_once() {
        let mut conversation = Conversation::default();
        conversation.apply(&request("r1", "Bash", json!({})));
        conversation.apply(&request("r2", "Bash", json!({})));

        assert_eq!(conversation.decide("r2", false), Some(1));
        assert_eq!(conversation.decide("r2", true), None);
        assert_eq!(conversation.decide("r9", true), None);
        assert_eq!(conversation.decide("r1", true), Some(0));

        let decisions: Vec<Decision> = conversation
            .entries()
            .iter()
            .map(|entry| match entry {
                Entry::Permission { decision, .. } => *decision,
                other => panic!("not a permission: {other:?}"),
            })
            .collect();
        assert_eq!(decisions, [Decision::Allowed, Decision::Denied]);
        assert!(!conversation.has_open_request());
    }

    #[test]
    fn claudes_questions_come_with_their_options() {
        let mut conversation = Conversation::default();

        conversation.apply(&ask("r1"));

        let Entry::Question {
            questions, answer, ..
        } = &conversation.entries()[0]
        else {
            panic!()
        };
        assert_eq!(*answer, Answer::Open);
        assert_eq!(questions.len(), 2);
        assert_eq!(questions[0].question, "Which one?");
        assert_eq!(questions[0].header, "Choice");
        assert!(!questions[0].multi_select);
        assert_eq!(
            questions[0].options[1],
            QuestionOption {
                label: "B".to_string(),
                description: "the second".to_string(),
                preview: None,
            }
        );
        assert!(questions[1].multi_select);
        assert_eq!(questions[1].options[1].description, "");
    }

    #[test]
    fn an_option_brings_its_preview_unless_that_is_empty() {
        let mut conversation = Conversation::default();

        conversation.apply(&ask("r1"));

        let Entry::Question { questions, .. } = &conversation.entries()[0] else {
            panic!()
        };
        assert_eq!(questions[1].options[0].preview.as_deref(), Some("x = 1"));
        assert_eq!(questions[1].options[1].preview, None);
    }

    #[test]
    fn answers_are_recorded_if_there_is_one_per_question() {
        let mut conversation = Conversation::default();
        conversation.apply(&ask("r1"));

        assert_eq!(conversation.answer("r1", &["A".to_string()]), None);
        assert_eq!(
            conversation.answer("r1", &["A".to_string(), "X, Y".to_string()]),
            Some(0)
        );
        assert_eq!(
            conversation.answer("r1", &["B".to_string(), "X".to_string()]),
            None
        );

        let Entry::Question { answer, .. } = &conversation.entries()[0] else {
            panic!()
        };
        assert_eq!(
            *answer,
            Answer::Given {
                answers: vec!["A".to_string(), "X, Y".to_string()]
            }
        );
    }

    #[test]
    fn a_question_tool_with_an_unexpected_input_is_shown_as_a_permission() {
        let mut conversation = Conversation::default();

        conversation.apply(&request("r1", "AskUserQuestion", json!({"questions": "?"})));
        conversation.apply(&request("r2", "AskUserQuestion", json!({"questions": []})));

        assert!(matches!(
            conversation.entries()[0],
            Entry::Permission { .. }
        ));
        assert!(matches!(
            conversation.entries()[1],
            Entry::Permission { .. }
        ));
    }

    #[test]
    fn open_requests_are_dropped_when_nobody_can_answer_them_any_more() {
        let mut conversation = Conversation::default();
        conversation.apply(&request("r1", "Bash", json!({})));
        conversation.decide("r1", true);
        conversation.apply(&request("r2", "Bash", json!({})));
        conversation.apply(&ask("r3"));

        assert_eq!(conversation.drop_open_requests(), Some(1));

        assert!(matches!(
            conversation.entries()[0],
            Entry::Permission {
                decision: Decision::Allowed,
                ..
            }
        ));
        assert!(matches!(
            conversation.entries()[1],
            Entry::Permission {
                decision: Decision::Dropped,
                ..
            }
        ));
        assert!(matches!(
            conversation.entries()[2],
            Entry::Question {
                answer: Answer::Dropped,
                ..
            }
        ));
        assert!(!conversation.has_open_request());
        assert_eq!(conversation.drop_open_requests(), None);
    }

    #[test]
    fn the_ui_gets_entries_with_their_kind() {
        let entry = Entry::Notice {
            notice: Notice::ProcessEnded,
        };

        let json = serde_json::to_value(&entry).unwrap();

        assert_eq!(
            json,
            json!({"kind": "notice", "notice": {"kind": "processEnded"}})
        );
    }
}
