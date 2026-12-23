//! The earlier sessions of a project that can be taken up again (spec 0001, N1 to N5).
//!
//! Claude Code keeps a transcript file per session. Its format is internal and changes between
//! versions, so only this module and its children read it, they skip what they do not know,
//! and the rest of the core sees the types defined here.

mod claude_folder;
pub mod search;
pub mod tool_call;
mod transcript_summary;

use std::collections::BTreeMap;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::SystemTime;

use serde::Serialize;
use specta::Type;

pub use claude_folder::claude_folder;
pub use tool_call::{ToolCall, ToolField};

use crate::accounts::Accounts;
use crate::claude_stream;
use crate::conversation::{Conversation, Entry, Notice, ToolOutcome};
use crate::file_system::{FileInfo, FileSystem};
use crate::running_sessions::RunningSessions;
use crate::session_details::{self, SessionDetails};
use crate::slash_commands::{self, NamedCommands, SlashCommand};
use crate::sources;
use crate::timeline::{self, TimelineEvent, time};
use crate::tool_picture::RecordedCall;
use crate::usage::MAIN_ACCOUNT;
use crate::workflow;
use transcript_summary::TranscriptSummary;

/// How much is read from the start and from the end of a transcript. Transcripts grow to many
/// megabytes; what the list needs stands at their edges.
const EDGE_BYTES: u64 = 64 * 1024;

const TITLE_LENGTH: usize = 80;
const PROMPT_LENGTH: usize = 200;

/// An earlier session, as the "new session" dialog shows it.
/// How much of a subagent's transcript is read for its steps.
const SUBAGENT_BYTES: u64 = 400_000;

/// How many changes the timeline of a project holds at most.
const PROJECT_TIMELINE_LENGTH: usize = 500;

/// One change in a timeline, with the session that made it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimelineEntry {
    /// The project folder the session works in.
    pub project_path: String,
    pub session_id: String,
    /// The title Claude Code gave the session, if it gave one.
    pub session_title: Option<String>,
    pub event: TimelineEvent,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResumableSession {
    pub session_id: String,
    /// The title Claude Code gave the session, or else the start of its first message.
    pub title: String,
    /// When the session was last active, in seconds since 1970. A whole number, so the UI
    /// gets a plain number.
    pub last_active_seconds: u32,
    /// The user's last message, shortened.
    pub last_prompt: Option<String>,
    /// The session is running outside Tower right now and cannot be taken up.
    pub running_outside: bool,
}

/// Finds the resumable sessions of a folder.
pub struct ResumableSessions {
    file_system: Arc<dyn FileSystem>,
    running: Arc<dyn RunningSessions>,
    /// The config folder of Claude Code that is read: that of the account `main`, usually
    /// `~/.claude`, unless this was made for another account ([`Self::for_account`]).
    claude_folder: PathBuf,
    /// The accounts whose folders hold transcripts.
    accounts: Arc<Accounts>,
    /// Where the names the user gave to sessions are kept, if they are kept.
    names_file: Option<PathBuf>,
    /// The names the user gave, by session id. They go before Claude Code's titles. One set
    /// for all accounts.
    names: Arc<Mutex<BTreeMap<String, String>>>,
}

impl ResumableSessions {
    pub fn new(
        file_system: Arc<dyn FileSystem>,
        running: Arc<dyn RunningSessions>,
        claude_folder: PathBuf,
    ) -> Self {
        let accounts = Arc::new(Accounts::only_main(
            file_system.clone(),
            claude_folder.clone(),
        ));

        Self {
            file_system,
            running,
            claude_folder,
            accounts,
            names_file: None,
            names: Arc::new(Mutex::new(BTreeMap::new())),
        }
    }

    /// Reads the folders of these accounts from now on: that of `main` unless asked for
    /// another one.
    #[must_use]
    pub fn with_accounts(mut self, accounts: Arc<Accounts>) -> Self {
        self.claude_folder = accounts.folder(MAIN_ACCOUNT);
        self.accounts = accounts;
        self
    }

    /// The same, but reading the config folder of the given account. The names the user
    /// gave to sessions are shared.
    #[must_use]
    pub fn for_account(&self, account: &str) -> Self {
        Self {
            file_system: self.file_system.clone(),
            running: self.running.clone(),
            claude_folder: self.accounts.folder(account),
            accounts: self.accounts.clone(),
            names_file: self.names_file.clone(),
            names: self.names.clone(),
        }
    }

    /// The accounts whose folders are read.
    pub fn accounts(&self) -> &Accounts {
        &self.accounts
    }

    /// The earlier sessions of the project folder, the most recent first. Sessions in
    /// `open_in_tower` are left out. A transcript that cannot be read is left out, too.
    pub fn list(&self, project: &Path, open_in_tower: &HashSet<String>) -> Vec<ResumableSession> {
        let folder = self.transcript_folder(project);
        let mut files = self.file_system.list_files(&folder).unwrap_or_default();
        files.sort_by_key(|file| std::cmp::Reverse(file.modified));

        let running = self.running.session_ids();

        files
            .iter()
            .filter_map(|file| {
                let session_id = file.name.strip_suffix(".jsonl")?;
                if open_in_tower.contains(session_id) {
                    return None;
                }

                self.session(&folder, file, session_id, running.contains(session_id))
            })
            .collect()
    }

    fn session(
        &self,
        folder: &Path,
        file: &FileInfo,
        session_id: &str,
        running_outside: bool,
    ) -> Option<ResumableSession> {
        let path = folder.join(&file.name);
        let start = self.file_system.read_start(&path, EDGE_BYTES).ok()?;
        let end = self.file_system.read_end(&path, EDGE_BYTES).ok()?;
        let summary = TranscriptSummary::from_edges(&start, &end);

        // A transcript without a title and without a message holds no conversation.
        let title = self
            .name(session_id)
            .or(summary.title)
            .or(summary.first_prompt)?;

        Some(ResumableSession {
            session_id: session_id.to_string(),
            title: shorten(&title, TITLE_LENGTH),
            last_active_seconds: seconds(file.modified),
            last_prompt: summary
                .last_prompt
                .map(|prompt| shorten(&prompt, PROMPT_LENGTH)),
            running_outside,
        })
    }

    /// Keeps the names the user gives to sessions in this file, and reads those it holds.
    /// A file that is missing or broken means: no names yet.
    #[must_use]
    pub fn with_names(mut self, file: PathBuf) -> Self {
        let names = self
            .file_system
            .read_text(&file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();

        self.names = Arc::new(Mutex::new(names));
        self.names_file = Some(file);
        self
    }

    /// Gives the session a name of the user's, which goes before Claude Code's title
    /// everywhere. A blank name takes the user's name away again.
    pub fn rename(&self, session_id: &str, name: &str) {
        let mut names = self.lock_names();
        let name = name.trim();
        if name.is_empty() {
            names.remove(session_id);
        } else {
            names.insert(session_id.to_string(), name.to_string());
        }

        // If the file cannot be written, the name holds until Tower closes.
        if let Some(file) = &self.names_file
            && let Ok(text) = serde_json::to_string_pretty(&*names)
        {
            let _ = self.file_system.write_text(file, &text);
        }
    }

    /// The name the user gave the session, if they gave one.
    pub fn name(&self, session_id: &str) -> Option<String> {
        self.lock_names().get(session_id).cloned()
    }

    fn lock_names(&self) -> MutexGuard<'_, BTreeMap<String, String>> {
        self.names.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The name the user gave the session, or else the title Claude Code gave it, if any.
    pub fn title(&self, project: &Path, session_id: &str) -> Option<String> {
        if let Some(name) = self.name(session_id) {
            return Some(name);
        }

        let path = self
            .transcript_folder(project)
            .join(format!("{session_id}.jsonl"));
        let end = self.file_system.read_end(&path, EDGE_BYTES).ok()?;

        TranscriptSummary::from_edges("", &end).title
    }

    /// The commands a process named, with what their files say they do.
    pub fn slash_commands(&self, project: &Path, named: &NamedCommands) -> Vec<SlashCommand> {
        slash_commands::described(
            self.file_system.as_ref(),
            &self.claude_folder,
            project,
            named,
        )
    }

    /// The model and the context of a session as its transcript ends. Nothing is known if
    /// the transcript cannot be read.
    pub fn details(&self, project: &Path, session_id: &str) -> SessionDetails {
        let path = self
            .transcript_folder(project)
            .join(format!("{session_id}.jsonl"));
        let end = self
            .file_system
            .read_end(&path, EDGE_BYTES)
            .unwrap_or_default();

        session_details::of_transcript_end(&end)
    }

    /// The conversation of an earlier session so far. Empty if its transcript cannot be read.
    pub fn history(&self, project: &Path, session_id: &str) -> Vec<Entry> {
        let path = self
            .transcript_folder(project)
            .join(format!("{session_id}.jsonl"));
        let Ok(Some(text)) = self.file_system.read_text(&path) else {
            return Vec::new();
        };

        let mut conversation = Conversation::in_folder(project);
        for line in text.lines() {
            // A tool call notes when it began and how long it took.
            if let Some(written) = written_seconds(line) {
                conversation.at(Some(written));
            }
            if let Some(text) = transcript_summary::own_message_of_line(line) {
                let entry = serde_json::from_str::<serde_json::Value>(line).unwrap_or_default();
                let sent_seconds = entry["timestamp"]
                    .as_str()
                    .and_then(time::seconds_since_1970);
                conversation.push(Entry::User {
                    text,
                    sent_seconds,
                    pastes: Vec::new(),
                    images: transcript_summary::images_of(&entry),
                });
            }
            // What Claude Code wrote in place of an answer that failed is shown as the failure
            // it was, like while the session ran.
            if let Some(reason) = api_error_of_line(line) {
                conversation.push(Entry::Notice {
                    notice: Notice::turn_failed(reason),
                });
                continue;
            }
            for event in claude_stream::parse(line) {
                conversation.apply(&event);
            }
        }
        self.read_subagents(project, session_id, &mut conversation);
        self.read_workflows(project, session_id, &mut conversation);
        // A tool call without a result was cut off when the session stopped: nobody knows
        // how long it ran.
        conversation.at(None);
        conversation.settle(ToolOutcome::Failed);
        // Nor does a subagent or a workflow of then still run.
        conversation.forget_tasks();

        conversation.entries().to_vec()
    }

    /// Adds what the subagents of a session did to the tool calls that started them. Each
    /// subagent has a transcript of its own next to the session's, and a small file that
    /// names the tool call it belongs to.
    fn read_subagents(&self, project: &Path, session_id: &str, conversation: &mut Conversation) {
        let folder = self
            .transcript_folder(project)
            .join(session_id)
            .join("subagents");
        let Ok(files) = self.file_system.list_files(&folder) else {
            return;
        };

        for file in files {
            let Some(name) = file.name.strip_suffix(".meta.json") else {
                continue;
            };
            let agent = self
                .file_system
                .read_text(&folder.join(&file.name))
                .ok()
                .flatten()
                .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
                .and_then(|meta| meta["toolUseId"].as_str().map(str::to_string));
            let Some(agent) = agent else {
                continue;
            };
            // The end is enough: only the last steps are kept anyway.
            let Ok(steps) = self
                .file_system
                .read_end(&folder.join(format!("{name}.jsonl")), SUBAGENT_BYTES)
            else {
                continue;
            };

            for line in steps.lines() {
                for event in claude_stream::parse_of_subagent(&agent, line) {
                    conversation.apply(&event);
                }
            }
        }
    }

    /// Puts each workflow of a session as it ended into the call that started it (spec 0032,
    /// WE3). Claude Code keeps that state in a file per workflow next to the session's
    /// transcript; the task it names ties it to the call.
    fn read_workflows(&self, project: &Path, session_id: &str, conversation: &mut Conversation) {
        let folder = self.transcript_folder(project).join(session_id);

        for report in workflow::ended_runs(self.file_system.as_ref(), &folder) {
            conversation.apply(&claude_stream::StreamEvent::Workflow(report));
        }
    }

    /// What a session changed, oldest first. Empty if its transcript cannot be read.
    pub fn timeline(&self, project: &Path, session_id: &str) -> Vec<TimelineEntry> {
        let folder = self.transcript_folder(project);
        let title = self.title(project, session_id);

        self.session_timeline(project, &folder, session_id, title.as_deref())
    }

    /// What all sessions of the project folder changed, oldest first, whether they are open
    /// in Tower or not, on whatever account they ran. Only the newest
    /// `PROJECT_TIMELINE_LENGTH` changes are given.
    pub fn project_timeline(&self, project: &Path) -> Vec<TimelineEntry> {
        // A config folder that was copied to make an account holds the same sessions again.
        // Each session counts once, for the first account that has it.
        let mut seen = HashSet::new();
        let mut entries = Vec::new();
        for account in self.accounts.list() {
            let transcripts = self.for_account(&account.name);
            let folder = transcripts.transcript_folder(project);
            for session in transcripts.list(project, &seen) {
                entries.extend(transcripts.session_timeline(
                    project,
                    &folder,
                    &session.session_id,
                    Some(&session.title),
                ));
                seen.insert(session.session_id);
            }
        }
        // Stable, so changes at the same second keep the order they had in their session.
        entries.sort_by_key(|entry| entry.event.at_seconds);

        let surplus = entries.len().saturating_sub(PROJECT_TIMELINE_LENGTH);
        entries.split_off(surplus)
    }

    /// What all sessions of all the given project folders changed, oldest first. Only the
    /// newest `PROJECT_TIMELINE_LENGTH` changes are given.
    pub fn global_timeline(&self, projects: &[PathBuf]) -> Vec<TimelineEntry> {
        let mut entries: Vec<TimelineEntry> = projects
            .iter()
            .flat_map(|project| self.project_timeline(project))
            .collect();
        entries.sort_by_key(|entry| entry.event.at_seconds);

        let surplus = entries.len().saturating_sub(PROJECT_TIMELINE_LENGTH);
        entries.split_off(surplus)
    }

    fn session_timeline(
        &self,
        project: &Path,
        folder: &Path,
        session_id: &str,
        title: Option<&str>,
    ) -> Vec<TimelineEntry> {
        let path = folder.join(format!("{session_id}.jsonl"));
        let Ok(Some(text)) = self.file_system.read_text(&path) else {
            return Vec::new();
        };

        let project_path = project.to_string_lossy().into_owned();

        // Not every line of a transcript says when it was written. Such a change gets the
        // time of the one before it, so it keeps its place among other sessions' changes.
        let mut last_seconds = None;
        timeline::timeline(&text)
            .into_iter()
            .map(|mut event| {
                event.at_seconds = event.at_seconds.or(last_seconds);
                last_seconds = event.at_seconds;

                TimelineEntry {
                    project_path: project_path.clone(),
                    session_id: session_id.to_string(),
                    session_title: title.map(str::to_string),
                    event,
                }
            })
            .collect()
    }

    /// Every time a session touched a file: read, created, changed or deleted it. Empty if
    /// its transcript cannot be read.
    pub fn file_touches(&self, project: &Path, session_id: &str) -> Vec<timeline::FileTouch> {
        let path = self
            .transcript_folder(project)
            .join(format!("{session_id}.jsonl"));
        let Ok(Some(text)) = self.file_system.read_text(&path) else {
            return Vec::new();
        };

        timeline::file_touches(&text)
    }

    /// What a session and its subagents took from the web and made of it (spec 0029).
    /// Nothing if its transcript cannot be read.
    pub(crate) fn sources(
        &self,
        places: &sources::Places,
        session_id: &str,
    ) -> sources::SessionSources {
        let transcripts = self.all_transcripts(&places.folder, session_id);
        let saved = self.saved_fetches(
            &self
                .transcript_folder(&places.folder)
                .join(session_id)
                .join("tool-results"),
        );

        sources::sources(&transcripts, &saved, places, self.file_system.as_ref())
    }

    /// What Claude got from a call of the session or of one of its subagents.
    pub(crate) fn received(
        &self,
        project: &Path,
        session_id: &str,
        tool_id: &str,
    ) -> Option<String> {
        sources::received(&self.all_transcripts(project, session_id), tool_id)
    }

    /// The transcript of a session and those of its subagents. None if it cannot be read.
    fn all_transcripts(&self, project: &Path, session_id: &str) -> Vec<sources::Transcript> {
        let folder = self.transcript_folder(project);
        let path = folder.join(format!("{session_id}.jsonl"));
        let Ok(Some(text)) = self.file_system.read_text(&path) else {
            return Vec::new();
        };

        let mut transcripts = vec![sources::Transcript { agent: None, text }];
        transcripts.extend(self.subagent_transcripts(&folder.join(session_id).join("subagents")));

        transcripts
    }

    /// The whole transcripts of the subagents in the folder, with what they were asked to do.
    fn subagent_transcripts(&self, folder: &Path) -> Vec<sources::Transcript> {
        let files = self.file_system.list_files(folder).unwrap_or_default();

        files
            .iter()
            .filter_map(|file| {
                let name = file.name.strip_suffix(".meta.json")?;
                let meta: serde_json::Value = self
                    .file_system
                    .read_text(&folder.join(&file.name))
                    .ok()
                    .flatten()
                    .and_then(|text| serde_json::from_str(&text).ok())?;
                let agent = sources::Subagent {
                    tool_id: meta["toolUseId"].as_str()?.to_string(),
                    description: meta["description"].as_str().unwrap_or_default().to_string(),
                };
                let text = self
                    .file_system
                    .read_text(&folder.join(format!("{name}.jsonl")))
                    .ok()
                    .flatten()?;

                Some(sources::Transcript {
                    agent: Some(agent),
                    text,
                })
            })
            .collect()
    }

    /// The files `WebFetch` put aside in the folder, named `webfetch-<milliseconds>-…`.
    fn saved_fetches(&self, folder: &Path) -> Vec<sources::SavedFetch> {
        let files = self.file_system.list_files(folder).unwrap_or_default();

        files
            .iter()
            .filter_map(|file| {
                let rest = file.name.strip_prefix("webfetch-")?;
                let millis = rest.split(['-', '.']).next()?.parse().ok()?;

                Some(sources::SavedFetch {
                    path: folder.join(&file.name),
                    at_millis: millis,
                })
            })
            .collect()
    }

    /// Whether the session is running right now, wherever it was started.
    pub fn is_running(&self, session_id: &str) -> bool {
        self.running.session_ids().contains(session_id)
    }

    /// When the transcript of a session was last written, in seconds since 1970 (UTC).
    /// `None` if it has none yet.
    pub fn last_active(&self, project: &Path, session_id: &str) -> Option<u32> {
        let name = format!("{session_id}.jsonl");
        let files = self
            .file_system
            .list_files(&self.transcript_folder(project))
            .ok()?;

        files
            .iter()
            .find(|file| file.name == name)
            .map(|file| seconds(file.modified))
    }

    /// The last message the user wrote in a session, shortened. `None` if its transcript
    /// names none.
    pub fn last_prompt(&self, project: &Path, session_id: &str) -> Option<String> {
        let path = self
            .transcript_folder(project)
            .join(format!("{session_id}.jsonl"));
        let end = self.file_system.read_end(&path, EDGE_BYTES).ok()?;

        TranscriptSummary::from_edges("", &end)
            .last_prompt
            .map(|prompt| shorten(&prompt, PROMPT_LENGTH))
    }

    /// What a session itself wrote to a file, edit by edit, oldest first. Empty if its
    /// transcript cannot be read.
    pub fn file_edits(
        &self,
        project: &Path,
        session_id: &str,
        file: &str,
    ) -> Vec<timeline::FileEdit> {
        let path = self
            .transcript_folder(project)
            .join(format!("{session_id}.jsonl"));
        let Ok(Some(text)) = self.file_system.read_text(&path) else {
            return Vec::new();
        };

        timeline::file_edits(&text, project, file)
    }

    /// One tool call of a session with all of its input and output, or `None` if the
    /// transcript does not have it.
    pub fn tool_call(&self, project: &Path, session_id: &str, tool_id: &str) -> Option<ToolCall> {
        let text = self.transcript_text(project, session_id)?;

        tool_call::find(&text, tool_id)
    }

    /// What a tool call handed over and what Claude Code recorded about the file it changed,
    /// or `None` if the transcript does not have the call.
    pub fn recorded_call(
        &self,
        project: &Path,
        session_id: &str,
        tool_id: &str,
    ) -> Option<RecordedCall> {
        let text = self.transcript_text(project, session_id)?;

        tool_call::recorded(&text, tool_id)
    }

    fn transcript_text(&self, project: &Path, session_id: &str) -> Option<String> {
        let path = self
            .transcript_folder(project)
            .join(format!("{session_id}.jsonl"));

        self.file_system.read_text(&path).ok().flatten()
    }

    /// Where Claude Code keeps the transcripts of a working folder: every character that is
    /// no letter or digit becomes `-`.
    fn transcript_folder(&self, project: &Path) -> PathBuf {
        let name: String = project
            .to_string_lossy()
            .chars()
            .map(|character| {
                if character.is_ascii_alphanumeric() {
                    character
                } else {
                    '-'
                }
            })
            .collect();

        self.claude_folder.join("projects").join(name)
    }
}

/// One line of at most `length` characters: line breaks and runs of spaces become one space.
/// When a line of a transcript was written, in seconds since 1970, if it says so.
fn written_seconds(line: &str) -> Option<u32> {
    // Most lines are long: the time is looked up only where one is named.
    if !line.contains("\"timestamp\"") {
        return None;
    }
    let entry = serde_json::from_str::<serde_json::Value>(line).ok()?;

    entry["timestamp"]
        .as_str()
        .and_then(time::seconds_since_1970)
}

fn shorten(text: &str, length: usize) -> String {
    let one_line = text.split_whitespace().collect::<Vec<_>>().join(" ");

    if one_line.chars().count() <= length {
        return one_line;
    }

    let mut shortened: String = one_line.chars().take(length - 1).collect();
    shortened.push('…');
    shortened
}

/// Seconds since 1970. A time before that is 0; u32 lasts until the year 2106.
fn seconds(time: SystemTime) -> u32 {
    let since = time
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());

    u32::try_from(since).unwrap_or(u32::MAX)
}

/// The text of a line that stands for a failed request to the API (`isApiErrorMessage`), or
/// `None` if the line is none. A subagent's failure is not the session's.
fn api_error_of_line(line: &str) -> Option<String> {
    if !line.contains("isApiErrorMessage") {
        return None;
    }
    let entry: serde_json::Value = serde_json::from_str(line).ok()?;
    if entry["isApiErrorMessage"] != true || entry["isSidechain"] == true {
        return None;
    }
    let texts: Vec<&str> = entry["message"]["content"]
        .as_array()?
        .iter()
        .filter_map(|block| block["text"].as_str())
        .collect();

    Some(texts.join("\n"))
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use serde_json::json;

    use super::*;
    use crate::file_system::MemoryFileSystem;
    use crate::running_sessions::FixedRunningSessions;

    const FOLDER: &str = "/home/me/.claude/projects/-work-my-app-v2";

    fn at(seconds: u64) -> SystemTime {
        SystemTime::UNIX_EPOCH + Duration::from_secs(seconds)
    }

    fn transcript(title: &str, last_prompt: &str) -> String {
        format!(
            "{{\"type\":\"user\",\"message\":{{\"content\":\"first\"}}}}\n\
             {{\"type\":\"ai-title\",\"aiTitle\":\"{title}\"}}\n\
             {{\"type\":\"last-prompt\",\"lastPrompt\":\"{last_prompt}\"}}\n"
        )
    }

    fn sessions(files: &Arc<MemoryFileSystem>, running: &[&str]) -> ResumableSessions {
        ResumableSessions::new(
            files.clone(),
            Arc::new(FixedRunningSessions::of(running)),
            PathBuf::from("/home/me/.claude"),
        )
    }

    fn list(files: &Arc<MemoryFileSystem>) -> Vec<ResumableSession> {
        sessions(files, &[]).list(Path::new("/work/my_app.v2"), &HashSet::new())
    }

    #[test]
    fn finds_the_transcripts_of_the_folder_with_title_time_and_last_prompt() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file_modified(
            format!("{FOLDER}/aaa.jsonl"),
            &transcript("Fix it", "go on"),
            at(5),
        );

        assert_eq!(
            list(&files),
            [ResumableSession {
                session_id: "aaa".to_string(),
                title: "Fix it".to_string(),
                last_active_seconds: 5,
                last_prompt: Some("go on".to_string()),
                running_outside: false,
            }]
        );
    }

    #[test]
    fn the_most_recent_session_comes_first() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file_modified(
            format!("{FOLDER}/old.jsonl"),
            &transcript("Old", "x"),
            at(1),
        );
        files.add_file_modified(
            format!("{FOLDER}/new.jsonl"),
            &transcript("New", "x"),
            at(9),
        );
        files.add_file_modified(
            format!("{FOLDER}/mid.jsonl"),
            &transcript("Mid", "x"),
            at(5),
        );

        let titles: Vec<String> = list(&files)
            .into_iter()
            .map(|session| session.title)
            .collect();

        assert_eq!(titles, ["New", "Mid", "Old"]);
    }

    #[test]
    fn a_session_without_a_title_is_named_after_its_first_message() {
        let files = Arc::new(MemoryFileSystem::new());
        let text = "{\"type\":\"user\",\"message\":{\"content\":\"Please  fix\\nthe bug\"}}\n";
        files.add_file(format!("{FOLDER}/aaa.jsonl"), text);

        let listed = list(&files);

        assert_eq!(listed[0].title, "Please fix the bug");
        assert_eq!(listed[0].last_prompt, None);
    }

    #[test]
    fn leaves_out_sessions_that_are_open_in_tower() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(format!("{FOLDER}/aaa.jsonl"), &transcript("A", "x"));
        files.add_file(format!("{FOLDER}/bbb.jsonl"), &transcript("B", "x"));
        let open = HashSet::from(["aaa".to_string()]);

        let listed = sessions(&files, &[]).list(Path::new("/work/my_app.v2"), &open);

        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].session_id, "bbb");
    }

    #[test]
    fn marks_sessions_that_are_running_outside() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file_modified(format!("{FOLDER}/aaa.jsonl"), &transcript("A", "x"), at(2));
        files.add_file_modified(format!("{FOLDER}/bbb.jsonl"), &transcript("B", "x"), at(1));

        let listed = sessions(&files, &["bbb"]).list(Path::new("/work/my_app.v2"), &HashSet::new());

        assert!(!listed[0].running_outside);
        assert!(listed[1].running_outside);
    }

    #[test]
    fn a_transcript_without_a_conversation_is_left_out_and_the_rest_stays() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(format!("{FOLDER}/broken.jsonl"), "this is not a transcript");
        files.add_file(format!("{FOLDER}/empty.jsonl"), "");
        files.add_file(format!("{FOLDER}/good.jsonl"), &transcript("Good", "x"));

        let listed = list(&files);

        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].title, "Good");
    }

    #[test]
    fn ignores_files_that_are_no_transcripts_and_other_folders() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(format!("{FOLDER}/notes.txt"), &transcript("Notes", "x"));
        files.add_file(
            format!("{FOLDER}/aaa/subagents/bbb.jsonl"),
            &transcript("Sub", "x"),
        );
        files.add_file(
            "/home/me/.claude/projects/-work-other/ccc.jsonl",
            &transcript("Other", "x"),
        );

        assert_eq!(list(&files), []);
    }

    #[test]
    fn a_folder_without_transcripts_has_no_sessions() {
        assert_eq!(list(&Arc::new(MemoryFileSystem::new())), []);
    }

    #[test]
    fn the_summary_of_a_compacted_session_stands_in_its_notice() {
        let files = Arc::new(MemoryFileSystem::new());
        let text = [
            r#"{"type":"system","subtype":"compact_boundary","compactMetadata":{"postTokens":5}}"#,
            r#"{"type":"user","isCompactSummary":true,"message":{"content":"What was said"}}"#,
        ]
        .join("\n");
        files.add_file(format!("{FOLDER}/aaa.jsonl"), &text);

        assert_eq!(
            sessions(&files, &[]).history(Path::new("/work/my_app.v2"), "aaa"),
            [Entry::Notice {
                notice: Notice::Compacted {
                    summary: Some("What was said".to_string())
                }
            }]
        );
    }

    #[test]
    fn reads_the_conversation_of_an_earlier_session() {
        let files = Arc::new(MemoryFileSystem::new());
        let text = [
            r#"{"type":"mode","mode":"default"}"#,
            r#"{"type":"user","message":{"content":"Read the file"}}"#,
            r#"{"type":"user","isMeta":true,"message":{"content":"inserted"}}"#,
            r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t1","name":"Read","input":{"file_path":"/a"}}]}}"#,
            r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","content":"x"}]}}"#,
            r#"{"type":"assistant","message":{"content":[{"type":"text","text":"It says x."}]}}"#,
            r#"{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"text","text":"subagent"}]}}"#,
            r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t2","name":"Bash","input":{"command":"ls"}}]}}"#,
        ]
        .join("\n");
        files.add_file(format!("{FOLDER}/aaa.jsonl"), &text);

        let call = sessions(&files, &[]).tool_call(Path::new("/work/my_app.v2"), "aaa", "t1");
        assert_eq!(call.and_then(|call| call.output).as_deref(), Some("x"));

        let history = sessions(&files, &[]).history(Path::new("/work/my_app.v2"), "aaa");

        assert_eq!(
            history,
            [
                Entry::User {
                    text: "Read the file".to_string(),
                    sent_seconds: None,
                    pastes: Vec::new(),
                    images: Vec::new(),
                },
                Entry::Tool {
                    id: "t1".to_string(),
                    name: "Read".to_string(),
                    summary: "/a".to_string(),
                    outcome: ToolOutcome::Succeeded,
                    steps: Vec::new(),
                    task: None,
                    page: None,
                    picture: None,
                    changes: None,
                    workflow: None,
                    worktree: None,
                    tokens: None,
                    started_seconds: None,
                    seconds: None,
                },
                Entry::Assistant {
                    text: "It says x.".to_string(),
                    streaming: false
                },
                Entry::Tool {
                    id: "t2".to_string(),
                    name: "Bash".to_string(),
                    summary: "ls".to_string(),
                    outcome: ToolOutcome::Failed,
                    steps: Vec::new(),
                    task: None,
                    page: None,
                    picture: None,
                    changes: None,
                    workflow: None,
                    worktree: None,
                    tokens: None,
                    started_seconds: None,
                    seconds: None,
                },
            ]
        );
    }

    #[test]
    fn a_name_of_the_user_goes_before_the_title_of_claude_code() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{FOLDER}/aaa.jsonl"),
            &transcript("Claude's title", "Hi"),
        );
        let sessions = sessions(&files, &[]);

        sessions.rename("aaa", "  Mein Name ");

        let project = Path::new("/work/my_app.v2");
        assert_eq!(sessions.title(project, "aaa").as_deref(), Some("Mein Name"));
        assert_eq!(
            sessions.list(project, &HashSet::new())[0].title,
            "Mein Name"
        );
    }

    #[test]
    fn a_blank_name_brings_back_the_title_of_claude_code() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{FOLDER}/aaa.jsonl"),
            &transcript("Claude's title", "Hi"),
        );
        let sessions = sessions(&files, &[]);
        sessions.rename("aaa", "Mein Name");

        sessions.rename("aaa", " ");

        let title = sessions.title(Path::new("/work/my_app.v2"), "aaa");
        assert_eq!(title.as_deref(), Some("Claude's title"));
    }

    #[test]
    fn names_are_known_again_after_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let file = PathBuf::from("/home/me/.config/tower/session-names.json");
        sessions(&files, &[])
            .with_names(file.clone())
            .rename("aaa", "Mein Name");

        let after = sessions(&files, &[]).with_names(file);

        assert_eq!(after.name("aaa").as_deref(), Some("Mein Name"));
    }

    #[test]
    fn a_call_of_the_history_says_how_long_it_took_unless_it_was_cut_off() {
        let files = Arc::new(MemoryFileSystem::new());
        let text = [
            r#"{"type":"assistant","timestamp":"2026-12-06T13:00:00.000Z","message":{"content":[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"make"}}]}}"#,
            r#"{"type":"user","timestamp":"2026-12-06T13:00:42.000Z","message":{"content":[{"type":"tool_result","tool_use_id":"t1","content":"x"}]}}"#,
            r#"{"type":"assistant","timestamp":"2026-12-06T13:01:00.000Z","message":{"content":[{"type":"tool_use","id":"t2","name":"Bash","input":{"command":"ls"}}]}}"#,
        ]
        .join("\n");
        files.add_file(format!("{FOLDER}/aaa.jsonl"), &text);

        let history = sessions(&files, &[]).history(Path::new("/work/my_app.v2"), "aaa");

        let times: Vec<_> = history
            .iter()
            .map(|entry| match entry {
                Entry::Tool {
                    started_seconds,
                    seconds,
                    ..
                } => (started_seconds.is_some(), *seconds),
                other => panic!("not a tool: {other:?}"),
            })
            .collect();
        assert_eq!(times, [(true, Some(42)), (true, None)]);
    }

    #[test]
    fn a_message_of_the_history_says_when_it_was_sent() {
        let files = Arc::new(MemoryFileSystem::new());
        let line =
            r#"{"type":"user","timestamp":"2026-12-06T13:00:00.000Z","message":{"content":"Hi"}}"#;
        files.add_file(format!("{FOLDER}/aaa.jsonl"), line);

        let history = sessions(&files, &[]).history(Path::new("/work/my_app.v2"), "aaa");

        assert_eq!(
            history,
            [Entry::User {
                text: "Hi".to_string(),
                sent_seconds: Some(1_796_562_000),
                pastes: Vec::new(),
                images: Vec::new(),
            }]
        );
    }

    #[test]
    fn a_message_of_the_history_keeps_the_images_that_went_along() {
        let files = Arc::new(MemoryFileSystem::new());
        let line = r#"{"type":"user","message":{"content":[
            {"type":"text","text":"Which colour?"},
            {"type":"image","source":{"type":"base64","media_type":"image/png","data":"iVBORw0KGgo="}}
        ]}}"#
            .replace('\n', "");
        files.add_file(format!("{FOLDER}/aaa.jsonl"), &line);

        let history = sessions(&files, &[]).history(Path::new("/work/my_app.v2"), "aaa");

        let [Entry::User { text, images, .. }] = history.as_slice() else {
            panic!("one message of the user: {history:?}");
        };
        assert_eq!(text, "Which colour?\n[Image #1]");
        assert_eq!(
            images,
            &[crate::composer::MessageImage::of(
                &crate::composer::ImageAttachment {
                    media_type: "image/png".to_string(),
                    data: "iVBORw0KGgo=".to_string(),
                }
            )]
        );
    }

    #[test]
    fn the_timeline_of_a_project_has_the_changes_of_all_its_sessions_in_order() {
        let files = Arc::new(MemoryFileSystem::new());
        let session = |time: &str, id: &str, path: &str| {
            [
                r#"{"type":"user","message":{"content":"Go"}}"#.to_string(),
                format!(
                    r#"{{"type":"assistant","timestamp":"{time}","message":{{"content":[{{"type":"tool_use","id":"{id}","name":"Edit","input":{{"file_path":"{path}"}}}}]}}}}"#
                ),
            ]
            .join("\n")
        };
        files.add_file(
            format!("{FOLDER}/aaa.jsonl"),
            &session("2026-12-06T13:00:10.000Z", "t1", "/late"),
        );
        files.add_file(
            format!("{FOLDER}/bbb.jsonl"),
            &session("2026-12-06T13:00:00.000Z", "t2", "/early"),
        );

        let timeline = sessions(&files, &[]).project_timeline(Path::new("/work/my_app.v2"));

        let changes: Vec<_> = timeline
            .iter()
            .map(|entry| (entry.session_id.as_str(), entry.event.subject.as_str()))
            .collect();
        assert_eq!(changes, [("bbb", "/early"), ("aaa", "/late")]);
    }

    #[test]
    fn the_global_timeline_has_the_changes_of_all_projects_in_order() {
        let files = Arc::new(MemoryFileSystem::new());
        let edit = |time: &str, path: &str| {
            format!(
                "{}\n{}",
                r#"{"type":"user","message":{"content":"Go"}}"#,
                json!({"type": "assistant", "timestamp": time, "message": {"content": [
                    {"type": "tool_use", "id": "t1", "name": "Edit", "input": {"file_path": path}}]}})
            )
        };
        files.add_file(
            format!("{FOLDER}/aaa.jsonl"),
            &edit("2026-12-06T13:00:10.000Z", "/late"),
        );
        files.add_file(
            "/home/me/.claude/projects/-work-other/bbb.jsonl",
            &edit("2026-12-06T13:00:00.000Z", "/early"),
        );

        let timeline = sessions(&files, &[]).global_timeline(&[
            PathBuf::from("/work/my_app.v2"),
            PathBuf::from("/work/other"),
        ]);

        let changes: Vec<_> = timeline
            .iter()
            .map(|entry| (entry.project_path.as_str(), entry.event.subject.as_str()))
            .collect();
        assert_eq!(
            changes,
            [("/work/other", "/early"), ("/work/my_app.v2", "/late")]
        );
    }

    #[test]
    fn the_history_of_a_session_shows_a_failed_request_as_the_failure_it_was() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{FOLDER}/aaa.jsonl"),
            &format!(
                "{}\n{}\n",
                json!({"type": "assistant", "message": {"content": [
                    {"type": "text", "text": "Ich sehe nach."}]}}),
                json!({"type": "assistant", "isApiErrorMessage": true, "error": "rate_limit",
                    "message": {"content": [{"type": "text", "text": "You've hit your limit"}]}}),
            ),
        );

        let history = sessions(&files, &[]).history(Path::new("/work/my_app.v2"), "aaa");

        assert_eq!(history.len(), 2);
        assert!(matches!(&history[0], Entry::Assistant { text, .. } if text == "Ich sehe nach."));
        assert_eq!(
            history[1],
            Entry::Notice {
                notice: Notice::TurnFailed {
                    reason: "You've hit your limit".to_string()
                }
            }
        );
    }

    #[test]
    fn the_history_of_a_session_has_the_steps_of_its_subagents() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{FOLDER}/aaa.jsonl"),
            &format!(
                "{}\n{}\n",
                json!({"type": "assistant", "message": {"content": [
                    {"type": "tool_use", "id": "t8", "name": "Agent", "input": {"description": "Look"}}]}}),
                json!({"type": "user", "message": {"content": [
                    {"type": "tool_result", "tool_use_id": "t8", "content": "done"}]}}),
            ),
        );
        files.add_file(
            format!("{FOLDER}/aaa/subagents/agent-a1.meta.json"),
            r#"{"agentType":"Explore","toolUseId":"t8"}"#,
        );
        files.add_file(
            format!("{FOLDER}/aaa/subagents/agent-a1.jsonl"),
            &format!(
                "{}\n{}\n",
                json!({"type": "assistant", "isSidechain": true, "message": {"content": [
                    {"type": "tool_use", "id": "s1", "name": "Glob", "input": {"pattern": "*.rs"}}]}}),
                json!({"type": "user", "isSidechain": true, "message": {"content": [
                    {"type": "tool_result", "tool_use_id": "s1", "content": "ok"}]}}),
            ),
        );

        let history = sessions(&files, &[]).history(Path::new("/work/my_app.v2"), "aaa");

        let Some(Entry::Tool { steps, .. }) = history.first() else {
            panic!("the Agent call is there: {history:?}");
        };
        assert_eq!(steps.len(), 1);
        assert_eq!(steps[0].name.as_deref(), Some("Glob"));
    }

    #[test]
    fn the_history_of_a_session_has_its_workflows_as_they_ended() {
        let files = Arc::new(MemoryFileSystem::new());
        let script = "export const meta = { name: 'probe', phases: [{ title: 'Eins' }] }";
        files.add_file(
            format!("{FOLDER}/aaa.jsonl"),
            &format!(
                "{}\n{}\n",
                json!({"type": "assistant", "message": {"content": [
                    {"type": "tool_use", "id": "t1", "name": "Workflow", "input": {"script": script}}]}}),
                json!({"type": "user", "message": {"content": [
                    {"type": "tool_result", "tool_use_id": "t1",
                        "content": "Workflow launched in background. Task ID: w7\nTranscript dir: /c/wf_1"}]}}),
            ),
        );
        files.add_file(
            format!("{FOLDER}/aaa/workflows/wf_1.json"),
            &json!({"taskId": "w7", "status": "completed", "workflowName": "probe",
                "phases": [{"title": "Eins"}], "totalToolCalls": 1, "workflowProgress": [
                    {"type": "workflow_phase", "index": 1, "title": "Eins"},
                    {"type": "workflow_agent", "index": 1, "label": "erster", "phaseIndex": 1,
                        "agentId": "a1", "state": "done", "toolCalls": 1}]})
            .to_string(),
        );

        let history = sessions(&files, &[]).history(Path::new("/work/my_app.v2"), "aaa");

        let Some(Entry::Tool {
            summary,
            workflow: Some(workflow),
            ..
        }) = history.first()
        else {
            panic!("the Workflow call is there: {history:?}");
        };
        assert_eq!(summary, "probe");
        assert_eq!(workflow.status, workflow::WorkflowStatus::Completed);
        assert_eq!(workflow.agents[0].label, "erster");
        assert_eq!(workflow.finished, 1);
    }

    #[test]
    fn a_workflow_without_a_file_from_its_end_was_stopped_with_its_process() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{FOLDER}/aaa.jsonl"),
            &format!(
                "{}\n{}\n",
                json!({"type": "assistant", "message": {"content": [
                    {"type": "tool_use", "id": "t1", "name": "Workflow", "input": {"name": "probe"}}]}}),
                json!({"type": "user", "message": {"content": [
                    {"type": "tool_result", "tool_use_id": "t1",
                        "content": "Workflow launched in background. Task ID: w7\nTranscript dir: /c/wf_1"}]}}),
            ),
        );

        let history = sessions(&files, &[]).history(Path::new("/work/my_app.v2"), "aaa");

        assert!(
            matches!(history.first(), Some(Entry::Tool { workflow: Some(workflow), .. })
            if workflow.status == workflow::WorkflowStatus::Stopped)
        );
    }

    #[test]
    fn a_session_without_a_transcript_has_no_history_and_no_title() {
        let files = Arc::new(MemoryFileSystem::new());

        assert_eq!(
            sessions(&files, &[]).history(Path::new("/work/my_app.v2"), "aaa"),
            []
        );
        assert_eq!(
            sessions(&files, &[]).title(Path::new("/work/my_app.v2"), "aaa"),
            None
        );
    }

    #[test]
    fn shortens_long_texts_to_one_line() {
        assert_eq!(shorten("a\n\n b\tc", 10), "a b c");
        assert_eq!(shorten("abcdefghij", 10), "abcdefghij");
        assert_eq!(shorten("abcdefghijk", 10), "abcdefghi…");
        assert_eq!(shorten("äöüäöüäöüäöü", 5), "äöüä…");
    }
}
