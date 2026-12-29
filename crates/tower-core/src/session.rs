//! The sessions Tower runs (spec 0001: K5, K6, K8, K9, N6, S2, L1).
//!
//! A session is a conversation with Claude Code in a project folder. Its process starts with
//! the first message, not before, because every process costs several hundred megabytes
//! (ADR 0004).

use std::collections::{HashMap, HashSet};
use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError, Weak};

use serde::Serialize;
use serde_json::{Value, json};
use specta::Type;

use crate::claude_process::{ClaudeLauncher, ClaudeProcess, Launch, Output};
use crate::claude_question::Question;
use crate::claude_stream::{self, BackgroundTask, HookMoment, StreamEvent};
use crate::composer::{ImageAttachment, MessageImage, Outgoing};
use crate::conversation::{Conversation, Entry, Notice, Step, ToolOutcome};
use crate::editing::ClaudeWrites;
use crate::file_system::FileSystem;
use crate::resume::{ResumableSessions, TimelineEntry, ToolCall};
use crate::session::session_file::StoredSession;
use crate::session_details::{PermissionMode, SessionDetails};
use crate::slash_commands::{NamedCommands, SlashCommand};
use crate::terminal::{
    NoTerminals, Terminal, TerminalLaunch, TerminalLauncher, TerminalOutput, TerminalSize,
};
use crate::tool_picture::{self, ToolPicture};
use crate::usage::{AccountUsage, MAIN_ACCOUNT, UsageBook, UsageReport};
use crate::workflow::{self, AgentState, WorkflowReport, WorkflowStatus};
use crate::worktree::{Worktree, WorktreeReader};

#[cfg(test)]
mod account_tests;
#[cfg(test)]
mod edit_tests;
#[cfg(test)]
mod image_tests;
pub mod paced_events;
mod session_file;
mod waiting;
#[cfg(test)]
mod worktree_tests;

pub use waiting::EditedMessage;
use waiting::Waiting;

/// The id of Tower's request to stop a turn. Claude Code only repeats it in its answer.
const STOP_REQUEST: &str = "tower-stop";
/// The id of the request that stops one piece of work beside the turn.
const STOP_TASK_REQUEST: &str = "tower-stop-task";

const TITLE_LENGTH: usize = 80;

/// A session as the side bar shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    /// The folder of the project the session belongs to.
    pub project_path: String,
    /// `None` until the session has something to be named after.
    pub title: Option<String>,
    pub state: SessionState,
    /// Messages the user wrote while Claude was working. They are sent one by one, each when
    /// the turn before it is over.
    pub queued: Vec<String>,
    /// The ids of the images that go along with each of them (see [`Sessions::message_image`]).
    pub queued_images: Vec<Vec<String>>,
    /// The one of them the user is editing. It is not sent meanwhile, nor are those behind it.
    pub edited: Option<EditedMessage>,
    /// Its model, how full its context is and what it has cost, as far as that is known.
    pub details: SessionDetails,
    /// The work that runs in the background of the session: subagents and shells the turn
    /// does not wait for.
    pub background: Vec<BackgroundTask>,
    /// How many tokens Claude has written in the turn that is running, or in the last one.
    /// It starts at zero with each message that is sent.
    pub turn_tokens: u32,
    /// The user pinned it: it stands before the other sessions of its project.
    pub pinned: bool,
    /// The user muted it: it goes on as before but does not ask for attention.
    pub muted: bool,
    /// What Claude Code expects the user to write next, from the end of a turn until the
    /// next message goes out. The UI offers it in the empty field to write in.
    pub suggestion: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SessionState {
    /// No process is running. The next message starts one.
    Resting,
    /// Claude is working on a turn.
    Working,
    /// The turn is over; the user is next.
    YourTurn,
    /// Claude Code asked something and cannot go on without the user.
    NeedsYou,
    /// The session is handed to a real terminal. Tower does not steer it meanwhile.
    InTerminal,
}

/// A part of a conversation that changed: the entries from `from` on are now these.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ConversationChange {
    pub session_id: String,
    pub from: u32,
    pub entries: Vec<Entry>,
}

/// Is told what changes while sessions run, so the UI can follow without asking.
pub trait SessionEvents: Send + Sync {
    fn session_changed(&self, session: &Session);
    fn conversation_changed(&self, change: &ConversationChange);
    /// The session is gone from Tower.
    fn session_closed(&self, session_id: &str);
    /// The session goes on under a new id (`/clear`). It stays where it was.
    fn session_renewed(&self, former_id: &str, session: &Session);
    /// Claude Code reported how much of the account's limits is used.
    fn usage_changed(&self, usage: &AccountUsage);
    /// The program in the session's terminal wrote this to its screen.
    fn terminal_output(&self, session_id: &str, bytes: &[u8]);
}

/// Where an open session works and where its transcript is read from.
pub struct SessionPlace {
    pub session_id: String,
    pub title: Option<String>,
    /// The folder the session works in.
    pub folder: PathBuf,
    /// Claude is working in it, or waits for the user in the middle of a turn.
    pub at_work: bool,
    /// The name of the account the session runs on.
    pub account: String,
    /// The transcripts of the account the session runs on.
    pub transcripts: ResumableSessions,
}

/// Why something could not be done with a session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum SessionError {
    /// Tower has no session with this id.
    UnknownSession,
    /// A message needs text.
    EmptyMessage,
    /// Claude is working in the session. Closing it needs the user's word.
    AtWork,
    /// The session has no such open request, or the answers do not fit its questions.
    UnknownRequest,
    /// The answer could not be handed to Claude Code.
    NotDelivered,
    /// The session is in a terminal and takes no messages from Tower meanwhile.
    InTerminal,
    /// The session is not in a terminal.
    NotInTerminal,
    /// The terminal could not be started.
    TerminalNotStarted { reason: String },
    /// Tower does not let a session change to this permission mode.
    ModeNotOffered,
}

impl fmt::Display for SessionError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SessionError::UnknownSession => write!(formatter, "there is no such session"),
            SessionError::EmptyMessage => write!(formatter, "the message is empty"),
            SessionError::AtWork => write!(formatter, "the session is at work"),
            SessionError::UnknownRequest => write!(formatter, "there is no such open request"),
            SessionError::NotDelivered => write!(formatter, "Claude Code did not take the answer"),
            SessionError::InTerminal => write!(formatter, "the session is in a terminal"),
            SessionError::NotInTerminal => write!(formatter, "the session is not in a terminal"),
            SessionError::ModeNotOffered => {
                write!(formatter, "the permission mode is not offered")
            }
            SessionError::TerminalNotStarted { reason } => {
                write!(formatter, "the terminal could not be started: {reason}")
            }
        }
    }
}

impl std::error::Error for SessionError {}

/// Makes the id of a new session.
pub type NewSessionId = Arc<dyn Fn() -> String + Send + Sync>;

/// Says what time it is, in seconds since 1970 (UTC).
pub type Now = Arc<dyn Fn() -> u32 + Send + Sync>;

/// Where Tower keeps which sessions are open, so they are back after a restart (spec 0001,
/// L3).
pub struct SessionStore {
    pub file_system: Arc<dyn FileSystem>,
    pub file: PathBuf,
    /// Where the last known usage of the account is kept.
    pub usage_file: PathBuf,
    /// Where the commands the last process named are kept.
    pub commands_file: PathBuf,
}

/// All sessions of Tower.
pub struct Sessions {
    shared: Arc<Shared>,
    terminals: Arc<dyn TerminalLauncher>,
}

struct Shared {
    launcher: Arc<dyn ClaudeLauncher>,
    events: Arc<dyn SessionEvents>,
    transcripts: Arc<ResumableSessions>,
    new_id: NewSessionId,
    now: Now,
    store: Option<SessionStore>,
    /// The text of the store's file as it was written last.
    stored: Mutex<String>,
    /// In the order the sessions were opened.
    live: Mutex<Vec<Live>>,
    /// What Claude Code said last about the limits of each account.
    usage: Mutex<UsageBook>,
    /// The commands the process that started last named, for sessions whose own process
    /// has not started yet.
    latest_commands: Mutex<Vec<SlashCommand>>,
    /// Reads the worktrees the sessions make (spec 0034). Without it they are not read.
    worktree_reader: OnceLock<WorktreeReader>,
    /// What every process adds to the system prompt of Claude Code.
    added_prompt: OnceLock<String>,
    /// Is told when Claude writes (spec 0044). Without it nobody is.
    claude_writes: OnceLock<Arc<dyn ClaudeWrites>>,
}

/// A worktree of a session that is to be read, outside of the lock.
struct DueWorktree {
    /// The id of the call it is shown at.
    call: String,
    shown: Worktree,
    base: Option<String>,
}

/// A worktree of a session as it was read.
struct ReadWorktree {
    call: String,
    now: Worktree,
    base: Option<String>,
}

/// A session with everything that belongs to it while Tower runs.
struct Live {
    session: Session,
    folder: PathBuf,
    /// The name of the account the session runs on.
    account: String,
    conversation: Conversation,
    waiting: Waiting,
    /// The input of each request that waits for the user. The answer hands it back.
    requests: HashMap<String, Value>,
    process: Option<Box<dyn ClaudeProcess>>,
    /// The real terminal the session is handed to, if it is.
    terminal: Option<Box<dyn Terminal>>,
    /// The commands the session's process named when it started. Empty before that.
    commands: Vec<SlashCommand>,
    /// All work that runs beside the turn, in the background or not.
    tasks: Vec<BackgroundTask>,
    /// The permission modes the session's process refused to change to. Shift+Tab leaves
    /// them out, so it does not get stuck before one.
    refused_modes: Vec<PermissionMode>,
    /// What the processes of this session that have ended cost, in thousandths of a US
    /// dollar. Each process counts its own cost from zero.
    cost_before: u32,
    /// Counts the processes of this session, so output of an old one is not taken for output
    /// of the current one.
    process_number: u64,
    /// Claude Code has a transcript of this session, so a new process goes on from it.
    has_transcript: bool,
    /// The conversation so far is still in the transcript only. It is read when it is needed,
    /// so a start with many sessions stays fast.
    history_pending: bool,
    /// Claude Code began a new conversation and names its id with the next `init` line.
    reset_pending: bool,
    /// The ids the session had before, while its process still runs: the process's output
    /// is taken in under the id it started with.
    former_ids: Vec<String>,
    /// The commit each worktree of the session is compared with, by the id of the call that
    /// made it (spec 0034, S1). Known from its first reading on.
    worktree_bases: HashMap<String, String>,
    /// The model the user chose when the session started; `None` where Claude Code's
    /// settings decide.
    model: Option<String>,
}

impl Sessions {
    /// Sessions that last as long as Tower runs.
    pub fn new(
        launcher: Arc<dyn ClaudeLauncher>,
        events: Arc<dyn SessionEvents>,
        transcripts: Arc<ResumableSessions>,
        new_id: NewSessionId,
        now: Now,
    ) -> Self {
        Self::build(launcher, events, transcripts, new_id, now, None)
    }

    /// Sessions that are remembered in the store. Those it holds are open again, resting.
    pub fn restored(
        launcher: Arc<dyn ClaudeLauncher>,
        events: Arc<dyn SessionEvents>,
        transcripts: Arc<ResumableSessions>,
        new_id: NewSessionId,
        now: Now,
        store: SessionStore,
    ) -> Self {
        Self::build(launcher, events, transcripts, new_id, now, Some(store))
    }

    fn build(
        launcher: Arc<dyn ClaudeLauncher>,
        events: Arc<dyn SessionEvents>,
        transcripts: Arc<ResumableSessions>,
        new_id: NewSessionId,
        now: Now,
        store: Option<SessionStore>,
    ) -> Self {
        // A file that is missing or cannot be read means: no sessions. Tower starts anyway.
        let text = store
            .as_ref()
            .and_then(|store| store.file_system.read_text(&store.file).ok().flatten())
            .unwrap_or_default();
        let live = session_file::parse(&text)
            .unwrap_or_default()
            .into_iter()
            .map(|stored| {
                let mut live = Live::restored(stored);
                // Its model and context stand at the end of its transcript.
                if live.has_transcript {
                    let said = transcripts
                        .for_account(&live.account)
                        .details(&live.folder, &live.session.id);
                    live.session.details.update(&said);
                }
                live
            })
            .collect();
        // Without a readable file nothing is known until the first turn ends.
        let usage = store
            .as_ref()
            .and_then(|store| {
                store
                    .file_system
                    .read_text(&store.usage_file)
                    .ok()
                    .flatten()
            })
            .map_or_default(|text| UsageBook::parse(&text));

        // Without a readable file no commands are known until a process starts.
        let latest_commands = store
            .as_ref()
            .and_then(|store| {
                store
                    .file_system
                    .read_text(&store.commands_file)
                    .ok()
                    .flatten()
            })
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();

        Self {
            shared: Arc::new(Shared {
                launcher,
                events,
                transcripts,
                new_id,
                now,
                store,
                stored: Mutex::new(text),
                live: Mutex::new(live),
                usage: Mutex::new(usage),
                latest_commands: Mutex::new(latest_commands),
                worktree_reader: OnceLock::new(),
                added_prompt: OnceLock::new(),
                claude_writes: OnceLock::new(),
            }),
            terminals: Arc::new(NoTerminals),
        }
    }

    /// All sessions: the pinned ones first, then the others, each group in the order the
    /// sessions were opened. So the pinned sessions of a project stand before its others.
    pub fn list(&self) -> Vec<Session> {
        let all = self.shared.lock();
        let in_group = |pinned: bool| {
            all.iter()
                .filter(move |live| live.session.pinned == pinned)
                .map(|live| live.session.clone())
        };

        in_group(true).chain(in_group(false)).collect()
    }

    /// The ids of all sessions.
    pub fn ids(&self) -> HashSet<String> {
        self.shared
            .lock()
            .iter()
            .map(|live| live.session.id.clone())
            .collect()
    }

    /// Whether the project folder has a session.
    pub fn has_session_in(&self, project: &Path) -> bool {
        self.shared.lock().iter().any(|live| live.folder == project)
    }

    /// Whether a session runs on the account with this name.
    pub fn uses_account(&self, account: &str) -> bool {
        self.shared
            .lock()
            .iter()
            .any(|live| live.account == account)
    }

    /// Opens a session that begins empty, on the account `main`. No process starts yet.
    pub fn start_fresh(&self, project: &Path) -> Session {
        self.start_fresh_on(MAIN_ACCOUNT, project, None)
    }

    /// Opens a session that begins empty, on the given account, with the model the user
    /// chose (`None`: Claude Code's settings decide). No process starts yet.
    pub fn start_fresh_on(&self, account: &str, project: &Path, model: Option<&str>) -> Session {
        let id = (self.shared.new_id)();

        self.open(
            account,
            project,
            id,
            None,
            Conversation::in_folder(project),
            false,
            model,
        )
    }

    /// Opens an earlier session of the account `main` with its conversation so far. No
    /// process starts yet. If the session is open already, that one is returned.
    pub fn resume(&self, project: &Path, session_id: &str, title: &str) -> Session {
        self.resume_on(MAIN_ACCOUNT, project, session_id, title)
    }

    /// Opens an earlier session of the given account with its conversation so far. No
    /// process starts yet. If the session is open already, that one is returned.
    pub fn resume_on(
        &self,
        account: &str,
        project: &Path,
        session_id: &str,
        title: &str,
    ) -> Session {
        if let Some(live) = self
            .shared
            .lock()
            .iter()
            .find(|live| live.session.id == session_id)
        {
            return live.session.clone();
        }

        let mut conversation = Conversation::in_folder(project);
        let transcripts = self.shared.transcripts.for_account(account);
        for entry in transcripts.history(project, session_id) {
            conversation.push(entry);
        }

        self.open(
            account,
            project,
            session_id.to_string(),
            Some(title.to_string()),
            conversation,
            true,
            None,
        )
    }

    #[allow(clippy::too_many_arguments)]
    fn open(
        &self,
        account: &str,
        project: &Path,
        id: String,
        title: Option<String>,
        conversation: Conversation,
        has_transcript: bool,
        model: Option<&str>,
    ) -> Session {
        let details = if has_transcript {
            self.shared
                .transcripts
                .for_account(account)
                .details(project, &id)
        } else {
            // Until Claude Code names its model, the session shows the chosen one.
            SessionDetails {
                model: model.map(str::to_string),
                ..SessionDetails::default()
            }
        };
        let session = Session {
            id,
            project_path: project.to_string_lossy().into_owned(),
            title,
            state: SessionState::Resting,
            queued: Vec::new(),
            queued_images: Vec::new(),
            edited: None,
            details,
            background: Vec::new(),
            turn_tokens: 0,
            pinned: false,
            muted: false,
            suggestion: None,
        };

        let mut all = self.shared.lock();
        all.push(Live {
            session: session.clone(),
            folder: project.to_path_buf(),
            account: account.to_string(),
            conversation,
            waiting: Waiting::default(),
            requests: HashMap::new(),
            process: None,
            terminal: None,
            process_number: 0,
            has_transcript,
            history_pending: false,
            reset_pending: false,
            former_ids: Vec::new(),
            cost_before: 0,
            commands: Vec::new(),
            tasks: Vec::new(),
            refused_modes: Vec::new(),
            worktree_bases: HashMap::new(),
            model: model.map(str::to_string),
        });
        self.shared.persist(&all);
        drop(all);
        self.shared.events.session_changed(&session);

        session
    }

    /// The conversation of a session, or `None` if Tower has no such session.
    /// Its worktrees are read first, as the session comes into view (spec 0034, S2).
    pub fn conversation(&self, session_id: &str) -> Option<Vec<Entry>> {
        self.shared.read_history_ahead(session_id);
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id)?;
        self.shared.read_history(live);
        let due = due_worktrees(live);
        if !due.is_empty() {
            drop(all);
            let read = self.shared.read_worktrees(due);
            all = self.shared.lock();
            let live = find(&mut all, session_id)?;
            show_worktrees(live, read);
        }

        let live = find(&mut all, session_id)?;
        Some(self.shared.told(live, live.conversation.entries().to_vec()))
    }

    /// How much of each account's limits is used at the given time, as far as Claude Code
    /// has said. An account nothing is known about is left out.
    pub fn usage(&self, now_seconds: u32) -> Vec<AccountUsage> {
        self.shared.lock_usage().at(now_seconds)
    }

    /// Books what Claude Code said about the limits of the account outside of a session,
    /// keeps it for the next start, tells the UI and gives what is known about the account
    /// now.
    pub fn book_usage(&self, account: &str, report: &UsageReport) -> AccountUsage {
        self.shared.take_usage(account, report)
    }

    /// Drops what is known about the limits of the account, for when the account is gone.
    pub fn forget_usage(&self, account: &str) {
        let mut usage = self.shared.lock_usage();
        usage.forget(account);
        self.shared.write_usage(&usage);
    }

    /// Gives the session a name of the user's. It stays, whatever title Claude Code gives the
    /// session later. A blank name brings Claude Code's title back.
    ///
    /// # Errors
    ///
    /// Fails if Tower has no such session.
    pub fn rename(&self, session_id: &str, name: &str) -> Result<Session, SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;

        self.shared.transcripts.rename(session_id, name);
        let folder = live.folder.clone();
        if let Some(title) = self.shared.transcripts_of(live).title(&folder, session_id) {
            live.session.title = Some(shorten(&title, TITLE_LENGTH));
        }
        self.shared.announce(live);
        let session = live.session.clone();
        self.shared.persist(&all);

        Ok(session)
    }

    /// Pins the session, so it stands before the other sessions of its project, or takes
    /// the pin away. Tower keeps it across a restart.
    ///
    /// # Errors
    ///
    /// Fails if Tower has no such session.
    pub fn set_pinned(&self, session_id: &str, pinned: bool) -> Result<Session, SessionError> {
        self.mark(session_id, |session| session.pinned = pinned)
    }

    /// Mutes the session, so it does not ask for attention, or lets it ask again. It goes on
    /// as before. Tower keeps it across a restart.
    ///
    /// # Errors
    ///
    /// Fails if Tower has no such session.
    pub fn set_muted(&self, session_id: &str, muted: bool) -> Result<Session, SessionError> {
        self.mark(session_id, |session| session.muted = muted)
    }

    /// Changes a mark of the user's on the session, says so and keeps it.
    fn mark(
        &self,
        session_id: &str,
        change: impl FnOnce(&mut Session),
    ) -> Result<Session, SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;

        change(&mut live.session);
        self.shared.announce(live);
        let session = live.session.clone();
        self.shared.persist(&all);

        Ok(session)
    }

    /// How to ask Claude Code about the session as it lies in its transcript, e.g. with
    /// `/context` (spec 0040): in its folder, with its account. `None` if Tower has no such
    /// session; `Some(None)` if the session has no transcript yet.
    pub fn question_about(&self, session_id: &str, command: &str) -> Option<Option<Question>> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id)?;
        if !live.has_transcript {
            return Some(None);
        }

        Some(Some(Question {
            folder: live.folder.clone(),
            config_folder: self.shared.config_folder(live),
            command: command.to_string(),
            resume: Some(live.session.id.clone()),
        }))
    }

    /// The commands the session takes when a message starts with `/`. Until its own
    /// process has started, these are the ones the process that started last named.
    pub fn slash_commands(&self, session_id: &str) -> Vec<SlashCommand> {
        let own = {
            let mut all = self.shared.lock();
            find(&mut all, session_id).map(|live| live.commands.clone())
        };

        match own {
            Some(commands) if !commands.is_empty() => commands,
            _ => self.shared.lock_latest_commands().clone(),
        }
    }

    /// What a session changed, oldest first. Empty if Tower has no such session.
    pub fn timeline(&self, session_id: &str) -> Vec<TimelineEntry> {
        let (folder, transcripts) = {
            let mut all = self.shared.lock();
            let Some(live) = find(&mut all, session_id) else {
                return Vec::new();
            };
            (live.folder.clone(), self.shared.transcripts_of(live))
        };

        // The transcript is read without holding the lock: it can be large.
        transcripts.timeline(&folder, session_id)
    }

    /// Where every open session works and where its transcript is read from, in the order
    /// of the list.
    pub fn places(&self) -> Vec<SessionPlace> {
        self.shared
            .lock()
            .iter()
            .map(|live| SessionPlace {
                session_id: live.session.id.clone(),
                title: live.session.title.clone(),
                folder: live.folder.clone(),
                at_work: live.at_work(),
                account: live.account.clone(),
                transcripts: self.shared.transcripts_of(live),
            })
            .collect()
    }

    /// One tool call of a session with all of its input and output. `None` if Tower has no
    /// such session or the session's transcript does not have the tool call.
    pub fn tool_call(&self, session_id: &str, tool_id: &str) -> Option<ToolCall> {
        let (folder, transcripts) = {
            let mut all = self.shared.lock();
            let live = find(&mut all, session_id)?;
            (live.folder.clone(), self.shared.transcripts_of(live))
        };

        // The transcript is read without holding the lock: it can be large.
        transcripts.tool_call(&folder, session_id, tool_id)
    }

    /// The picture the tool call of the session read or wrote. `None` if Tower has no such
    /// session or call, or if the call is about no picture.
    pub fn tool_picture(
        &self,
        file_system: &dyn FileSystem,
        session_id: &str,
        tool_id: &str,
    ) -> Option<ToolPicture> {
        let (file, folder, transcripts) = {
            let mut all = self.shared.lock();
            let live = find(&mut all, session_id)?;
            let file = live.conversation.picture_of(tool_id)?.clone();
            (file, live.folder.clone(), self.shared.transcripts_of(live))
        };

        // The files are read without holding the lock: they can be large.
        Some(tool_picture::load(file_system, &file, || {
            transcripts.recorded_call(&folder, session_id, tool_id)
        }))
    }

    /// An image the user sent along with a message of the session, or one that waits to go.
    pub fn message_image(&self, session_id: &str, image_id: &str) -> Option<MessageImage> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id)?;
        let sent = live
            .conversation
            .entries()
            .iter()
            .filter_map(|entry| match entry {
                Entry::User { images, .. } => Some(images),
                _ => None,
            })
            .flatten()
            .find(|image| image.id == image_id)
            .cloned();

        sent.or_else(|| live.waiting.image(image_id))
    }

    /// Closes the session: its process ends and it is gone from Tower. Its transcript stays,
    /// so it can be taken up again (spec 0001, S3 and S4).
    ///
    /// # Errors
    ///
    /// Fails if there is no such session, or if Claude is working in it and `even_at_work`
    /// is not set.
    pub fn close(&self, session_id: &str, even_at_work: bool) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let position = all
            .iter()
            .position(|live| live.session.id == session_id)
            .ok_or(SessionError::UnknownSession)?;
        if all[position].at_work() && !even_at_work {
            return Err(SessionError::AtWork);
        }

        let closed = all.remove(position);
        self.shared.persist(&all);
        // The process ends when the session is dropped. Not while the lock is held: its last
        // output may be on its way and wants the lock too.
        drop(all);
        drop(closed);
        self.shared.events.session_closed(session_id);

        Ok(())
    }

    /// How many sessions Claude is working in.
    pub fn at_work(&self) -> u32 {
        let count = self
            .shared
            .lock()
            .iter()
            .filter(|live| live.at_work())
            .count();

        u32::try_from(count).unwrap_or(u32::MAX)
    }

    /// Ends all processes, for when Tower quits. The sessions stay remembered.
    pub fn end_processes(&self) {
        let mut all = self.shared.lock();
        let processes: Vec<_> = all
            .iter_mut()
            .map(|live| {
                // Output that is still on its way belongs to no process any more.
                live.process_number += 1;
                live.session.state = SessionState::Resting;
                (live.process.take(), live.terminal.take())
            })
            .collect();
        drop(all);
        drop(processes);
    }

    /// Reads the worktrees the sessions make with this (spec 0034). Without it they are
    /// shown, but never read. Only the first reader counts.
    #[must_use]
    pub fn with_worktree_reader(self, reader: WorktreeReader) -> Self {
        let _ = self.shared.worktree_reader.set(reader);
        self
    }

    /// Has every process add this to Claude Code's system prompt. Only the first one counts.
    #[must_use]
    pub fn with_added_prompt(self, prompt: String) -> Self {
        let _ = self.shared.added_prompt.set(prompt);
        self
    }

    /// Tells this from now on when Claude writes (spec 0044). Only the first one counts.
    pub fn tell_when_claude_writes(&self, editor: Arc<dyn ClaudeWrites>) {
        let _ = self.shared.claude_writes.set(editor);
    }

    /// Starts real terminals with this from now on. Without it none can be started.
    #[must_use]
    pub fn with_terminals(mut self, terminals: Arc<dyn TerminalLauncher>) -> Self {
        self.terminals = terminals;
        self
    }

    /// Hands the session to a real terminal: Tower's own process ends and Claude Code goes
    /// on in the terminal, running `command` first if there is one. A session that is in a
    /// terminal already stays there.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session, if Claude is working in it, or if the terminal
    /// cannot be started.
    pub fn open_terminal(
        &self,
        session_id: &str,
        command: Option<&str>,
        size: TerminalSize,
    ) -> Result<Session, SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        if live.terminal.is_some() {
            return Ok(live.session.clone());
        }
        if live.at_work() {
            return Err(SessionError::AtWork);
        }

        // Two processes must never work on one session: Tower's own goes first. Its output
        // that is still on its way belongs to no process any more.
        live.process_number += 1;
        let ended = live.process.take();
        live.cost_before = live.session.details.cost_milli_usd.unwrap_or(0);

        let launch = TerminalLaunch {
            folder: live.folder.clone(),
            session_id: live.session.id.clone(),
            resume: live.has_transcript,
            command: command
                .map(str::trim)
                .filter(|command| !command.is_empty())
                .map(str::to_string),
            size,
            config_folder: self.shared.config_folder(live),
        };
        let shared = Arc::downgrade(&self.shared);
        let id = live.session.id.clone();
        let number = live.process_number;
        let on_output = Box::new(move |output| {
            Shared::take_terminal_output(&shared, &id, number, &output);
        });

        let started = self.terminals.launch(&launch, on_output);
        let result = match started {
            Ok(terminal) => {
                live.terminal = Some(terminal);
                live.has_transcript = true;
                live.session.state = SessionState::InTerminal;
                // The conversation goes on in the terminal, past what was suggested.
                live.session.suggestion = None;
                Ok(live.session.clone())
            }
            Err(error) => {
                live.session.state = SessionState::Resting;
                Err(SessionError::TerminalNotStarted {
                    reason: error.to_string(),
                })
            }
        };
        self.shared.announce(live);
        self.shared.persist(&all);
        // Not while the lock is held: the process's last output may want the lock too.
        drop(all);
        drop(ended);

        result
    }

    /// Hands the terminal of the session what the user typed.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session, if it is not in a terminal, or if the program in
    /// the terminal no longer takes input.
    pub fn write_terminal(&self, session_id: &str, input: &[u8]) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        let terminal = live.terminal.as_mut().ok_or(SessionError::NotInTerminal)?;

        terminal
            .write(input)
            .map_err(|_| SessionError::NotDelivered)
    }

    /// Tells the terminal of the session that its screen has another size now.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session or if it is not in a terminal.
    pub fn resize_terminal(
        &self,
        session_id: &str,
        size: TerminalSize,
    ) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        let terminal = live.terminal.as_mut().ok_or(SessionError::NotInTerminal)?;

        // A terminal that is just ending needs no size.
        let _ = terminal.resize(size);
        Ok(())
    }

    /// Takes the session back from its terminal: the program there ends and Tower shows the
    /// conversation again, with all that happened in the terminal.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session or if it is not in a terminal.
    pub fn close_terminal(&self, session_id: &str) -> Result<Session, SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        if live.terminal.is_none() {
            return Err(SessionError::NotInTerminal);
        }

        let ended = self.shared.terminal_ended(live);
        let session = live.session.clone();
        self.shared.persist(&all);
        drop(all);
        drop(ended);
        self.shared.show_history(session_id);

        Ok(session)
    }

    /// Sends a message to the session. While Claude is working, the message waits until the
    /// turn is over.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session or the message is blank. A process that cannot be
    /// started is no error here: the conversation gets a notice instead.
    pub fn send(&self, session_id: &str, text: &str) -> Result<(), SessionError> {
        self.send_with_images(session_id, text, Vec::new())
    }

    /// Sends a message with the images that go along. With an image the text can be blank.
    /// While Claude is working, the message waits with its images until the turn is over;
    /// they are kept in memory only, like all waiting messages.
    ///
    /// # Errors
    ///
    /// Fails like [`Sessions::send`]; a message without text and without an image is blank.
    pub fn send_with_images(
        &self,
        session_id: &str,
        text: &str,
        images: Vec<ImageAttachment>,
    ) -> Result<(), SessionError> {
        self.send_composed(session_id, Outgoing::with_images(text, images))
    }

    /// Sends a message as the composer put it together: with images, or with a text to
    /// show that differs from the text Claude Code gets.
    ///
    /// # Errors
    ///
    /// Fails like [`Sessions::send`]; a message without text and without an image is blank.
    pub fn send_composed(&self, session_id: &str, message: Outgoing) -> Result<(), SessionError> {
        if message.is_empty() {
            return Err(SessionError::EmptyMessage);
        }

        self.shared.read_history_ahead(session_id);
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        if live.terminal.is_some() {
            return Err(SessionError::InTerminal);
        }
        self.shared.read_history(live);

        if matches!(
            live.session.state,
            SessionState::Working | SessionState::NeedsYou
        ) {
            live.waiting.push(message);
            self.shared.announce(live);
        } else {
            self.shared.deliver(live, &message);
        }
        self.shared.persist(&all);

        Ok(())
    }

    /// Takes back a message that waits for the end of the turn: the `index`-th one in the
    /// line, if it is still the one with the text `shown`. If Claude Code got it meanwhile,
    /// or the line moved on, nothing changes.
    ///
    /// # Errors
    ///
    /// Fails if Tower has no such session.
    pub fn withdraw_queued(
        &self,
        session_id: &str,
        index: usize,
        shown: &str,
    ) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;

        if live.waiting.withdraw(index, shown).is_some() {
            self.shared.go_on(live);
            self.shared.persist(&all);
        }

        Ok(())
    }

    /// Puts a message that waits for the end of the turn to another place in the line. The
    /// `index`-th one goes there if it is still the one with the text `shown`; `to` counts in
    /// the line without it. If the line moved on meanwhile, nothing changes.
    ///
    /// # Errors
    ///
    /// Fails if Tower has no such session.
    pub fn move_queued(
        &self,
        session_id: &str,
        index: usize,
        shown: &str,
        to: usize,
    ) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;

        if live.waiting.move_to(index, shown, to) {
            self.shared.go_on(live);
            self.shared.persist(&all);
        }

        Ok(())
    }

    /// The user edits a message that waits for the end of the turn: the `index`-th one in the
    /// line, if it is still the one with the text `shown`. The answer is all of it, or `None`
    /// if it no longer waits there. Until [`Sessions::save_queued`] or
    /// [`Sessions::leave_queued`] it stays in the line, and so do those behind it.
    ///
    /// # Errors
    ///
    /// Fails if Tower has no such session.
    pub fn edit_queued(
        &self,
        session_id: &str,
        index: usize,
        shown: &str,
    ) -> Result<Option<Outgoing>, SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;

        let message = live.waiting.edit(index, shown);
        if message.is_some() {
            self.shared.announce(live);
        }

        Ok(message)
    }

    /// Puts what the user made of the message that is being edited in its place. If its turn
    /// came meanwhile, it goes to Claude at once.
    ///
    /// # Errors
    ///
    /// Fails if Tower has no such session, or if the message would be blank.
    pub fn save_queued(&self, session_id: &str, message: Outgoing) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        if live.waiting.is_editing() && message.is_empty() {
            return Err(SessionError::EmptyMessage);
        }

        live.waiting.save(message);
        self.shared.go_on(live);
        self.shared.persist(&all);

        Ok(())
    }

    /// Gives up editing: the message stays as it was. If its turn came meanwhile, it goes to
    /// Claude at once.
    ///
    /// # Errors
    ///
    /// Fails if Tower has no such session.
    pub fn leave_queued(&self, session_id: &str) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;

        live.waiting.leave();
        self.shared.go_on(live);
        self.shared.persist(&all);

        Ok(())
    }

    /// Answers a request for a permission (spec 0001, R1 to R3).
    ///
    /// # Errors
    ///
    /// Fails if the session has no such open request or Claude Code does not take the answer.
    pub fn decide_permission(
        &self,
        session_id: &str,
        request_id: &str,
        allow: bool,
    ) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        let input = live
            .requests
            .get(request_id)
            .ok_or(SessionError::UnknownRequest)?;

        let reply = if allow {
            claude_stream::allow_line(request_id, input)
        } else {
            claude_stream::deny_line(request_id, DENIED_BY_USER)
        };
        let from = live
            .conversation
            .decide(request_id, allow)
            .ok_or(SessionError::UnknownRequest)?;

        self.shared.answer(live, request_id, &reply, from)
    }

    /// Stops the turn the session is working on, with its subagents. The session stays
    /// open and is the user's turn again once Claude Code says the turn is over. Does
    /// nothing if no turn is running.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session or Claude Code does not take the request.
    pub fn stop_turn(&self, session_id: &str) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        if !matches!(
            live.session.state,
            SessionState::Working | SessionState::NeedsYou
        ) {
            return Ok(());
        }

        let sent = live.process.as_mut().is_some_and(|process| {
            process
                .send_line(&claude_stream::interrupt_line(STOP_REQUEST))
                .is_ok()
        });

        if sent {
            Ok(())
        } else {
            Err(SessionError::NotDelivered)
        }
    }

    /// Stops one piece of work that runs beside the turn of the session: a subagent or a
    /// shell. The turn and all other work go on. The work is gone from the session once
    /// Claude Code says it ended. Does nothing if the session has no such work.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session or Claude Code does not take the request.
    pub fn stop_task(&self, session_id: &str, task_id: &str) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        if !live.tasks.iter().any(|task| task.id == task_id) {
            return Ok(());
        }

        let sent = live.process.as_mut().is_some_and(|process| {
            process
                .send_line(&claude_stream::stop_task_line(STOP_TASK_REQUEST, task_id))
                .is_ok()
        });

        if sent {
            Ok(())
        } else {
            Err(SessionError::NotDelivered)
        }
    }

    /// Takes one piece of work off the session without asking Claude Code. For work that
    /// Claude Code no longer knows: it answers a stop for such work with `success` but never
    /// says it ended, so it would be shown for good (seen 2026-12-16 after `/compact`).
    ///
    /// # Errors
    ///
    /// Fails if there is no such session.
    pub fn forget_task(&self, session_id: &str, task_id: &str) -> Result<(), SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        if !live.tasks.iter().any(|task| task.id == task_id) {
            return Ok(());
        }

        live.tasks.retain(|task| task.id != task_id);
        self.shared.announce_tasks(live);
        let ended = StreamEvent::TaskChanged {
            id: task_id.to_string(),
            backgrounded: None,
            ended: true,
        };
        self.shared.show_task_at_its_call(live, &ended);
        // Claude Code will not say how a workflow ended either.
        let stopped = StreamEvent::Workflow(WorkflowReport {
            task: Some(task_id.to_string()),
            status: Some(WorkflowStatus::Stopped),
            ..WorkflowReport::default()
        });
        self.shared.show_task_at_its_call(live, &stopped);
        Ok(())
    }

    /// What one agent of the workflow that a tool call of the session started did, read from
    /// the agent's transcript (spec 0032, WT5 and WB4). `None` if Tower has no such session,
    /// call or agent, or does not know where the agent's transcript lies.
    pub fn workflow_steps(
        &self,
        file_system: &dyn FileSystem,
        session_id: &str,
        tool_id: &str,
        agent_id: &str,
    ) -> Option<Vec<Step>> {
        let (folder, running) = {
            let mut all = self.shared.lock();
            let live = find(&mut all, session_id)?;
            let workflow = live.conversation.workflow_of(tool_id)?;
            let agent = workflow.agent(agent_id)?;
            (
                PathBuf::from(workflow.transcript_dir.as_ref()?),
                agent.state == AgentState::Running,
            )
        };

        // The transcript is read without holding the lock: it can be large.
        Some(workflow::agent_steps(
            file_system,
            &folder,
            agent_id,
            running,
        ))
    }

    /// Changes how much the session does without asking. A running process is asked to
    /// change; the session shows the new mode once Claude Code says it changed. Without a
    /// process the mode is remembered, and the next process starts in it.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session, if Tower does not offer the mode, if the session
    /// is in a terminal, or if Claude Code does not take the request.
    pub fn set_permission_mode(
        &self,
        session_id: &str,
        mode: PermissionMode,
    ) -> Result<Session, SessionError> {
        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        if !PermissionMode::OFFERED.contains(&mode) {
            return Err(SessionError::ModeNotOffered);
        }
        if live.terminal.is_some() {
            return Err(SessionError::InTerminal);
        }

        if let Some(process) = live.process.as_mut() {
            process
                .send_line(&claude_stream::permission_mode_line(mode))
                .map_err(|_| SessionError::NotDelivered)?;
        } else {
            live.session.details.permission_mode = Some(mode);
            self.shared.announce(live);
        }

        Ok(live.session.clone())
    }

    /// Changes the session to the permission mode that follows its own, as Shift+Tab does
    /// in Claude Code's terminal. Modes its process refused are left out.
    ///
    /// # Errors
    ///
    /// Fails like [`Sessions::set_permission_mode`].
    pub fn next_permission_mode(&self, session_id: &str) -> Result<Session, SessionError> {
        let next = {
            let mut all = self.shared.lock();
            let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
            let current = live.session.details.permission_mode;

            match PermissionMode::after(current, &live.refused_modes) {
                Some(next) => next,
                // There is no other mode to change to.
                None => return Ok(live.session.clone()),
            }
        };

        self.set_permission_mode(session_id, next)
    }

    /// Answers Claude's questions (R5 to R8): per question what the user picked, in the order of the
    /// questions: the labels of the options, or the user's own text. Claude gets several of
    /// them joined by `, `.
    ///
    /// # Errors
    ///
    /// Fails if the session has no such open request, the number of answers is not that of
    /// the questions, an answer is blank, or Claude Code does not take the answer.
    pub fn answer_questions(
        &self,
        session_id: &str,
        request_id: &str,
        picked: &[Vec<String>],
    ) -> Result<(), SessionError> {
        let answers: Vec<String> = picked.iter().map(|labels| labels.join(", ")).collect();
        if answers.iter().any(|answer| answer.trim().is_empty()) {
            return Err(SessionError::UnknownRequest);
        }

        let mut all = self.shared.lock();
        let live = find(&mut all, session_id).ok_or(SessionError::UnknownSession)?;
        let mut input = live
            .requests
            .get(request_id)
            .ok_or(SessionError::UnknownRequest)?
            .clone();
        let from = live
            .conversation
            .answer(request_id, &answers)
            .ok_or(SessionError::UnknownRequest)?;

        // Claude Code wants its questions back, with the answers added under the wording of
        // each question.
        let by_question: serde_json::Map<String, Value> = input["questions"]
            .as_array()
            .into_iter()
            .flatten()
            .zip(&answers)
            .filter_map(|(question, answer)| {
                Some((question["question"].as_str()?.to_string(), json!(answer)))
            })
            .collect();
        input["answers"] = Value::Object(by_question);
        let reply = claude_stream::allow_line(request_id, &input);

        self.shared.answer(live, request_id, &reply, from)
    }
}

/// What Claude is told when the user denies a permission.
const DENIED_BY_USER: &str = "The user denied this.";

impl Shared {
    /// Locks, also after another thread panicked while holding the lock: a session whose
    /// update was cut short is still better shown than not.
    fn lock(&self) -> MutexGuard<'_, Vec<Live>> {
        self.live.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn lock_latest_commands(&self) -> MutexGuard<'_, Vec<SlashCommand>> {
        self.latest_commands
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    /// Takes in the commands a process named as it started, and keeps them for sessions
    /// whose process has not started yet, also after a restart of Tower.
    fn take_commands(&self, live: &mut Live, named: &NamedCommands) {
        live.commands = self
            .transcripts_of(live)
            .slash_commands(&live.folder, named);
        self.lock_latest_commands().clone_from(&live.commands);

        // If the file cannot be written, the commands are unknown after a restart until a
        // process starts.
        if let Some(store) = &self.store
            && let Ok(text) = serde_json::to_string(&live.commands)
        {
            let _ = store.file_system.write_text(&store.commands_file, &text);
        }
    }

    fn lock_usage(&self) -> MutexGuard<'_, UsageBook> {
        self.usage.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The transcripts of the account the session runs on.
    fn transcripts_of(&self, live: &Live) -> ResumableSessions {
        self.transcripts.for_account(&live.account)
    }

    /// The config folder a process of the session is pointed to. `None` on the account
    /// `main`, which is Claude Code's own folder.
    fn config_folder(&self, live: &Live) -> Option<PathBuf> {
        self.transcripts.accounts().config_folder(&live.account)
    }

    /// Writes the usage of all accounts to the store. If the file cannot be written, the
    /// usage is unknown after a restart until the next turn ends.
    fn write_usage(&self, usage: &UsageBook) {
        if let Some(store) = &self.store
            && let Ok(text) = usage.render()
        {
            let _ = store.file_system.write_text(&store.usage_file, &text);
        }
    }

    /// Takes in what Claude Code says about the limits, keeps it for the next start and
    /// tells the UI. Gives what is known about the account now.
    fn take_usage(&self, account: &str, report: &UsageReport) -> AccountUsage {
        let usage = {
            let mut book = self.lock_usage();
            let usage = book.take(account, report);
            self.write_usage(&book);
            usage
        };

        self.events.usage_changed(&usage);

        usage
    }

    /// Reads the conversation so far from the transcript, if that is still to do. The lock is
    /// held meanwhile, so [`Shared::read_history_ahead`] comes first wherever it can.
    fn read_history(&self, live: &mut Live) {
        if !live.history_pending {
            return;
        }

        let history = self
            .transcripts_of(live)
            .history(&live.folder, &live.session.id);
        live.take_history(history);
    }

    /// Does the same without holding the lock while it reads: a transcript can be large, and
    /// all other sessions and the window would wait.
    fn read_history_ahead(&self, session_id: &str) {
        let (folder, transcripts) = {
            let mut all = self.lock();
            match find(&mut all, session_id) {
                Some(live) if live.history_pending => {
                    (live.folder.clone(), self.transcripts_of(live))
                }
                _ => return,
            }
        };
        let history = transcripts.history(&folder, session_id);

        let mut all = self.lock();
        // Somebody else may have read it by now.
        if let Some(live) = find(&mut all, session_id)
            && live.history_pending
        {
            live.take_history(history);
        }
    }

    /// Reads the conversation of a session that came back from its terminal, and shows it.
    fn show_history(&self, session_id: &str) {
        self.read_history_ahead(session_id);
        if let Some(live) = find(&mut self.lock(), session_id) {
            self.announce_from(live, 0);
        }
    }

    /// Writes the open sessions to the store, if they differ from what it holds.
    fn persist(&self, all: &[Live]) {
        let Some(store) = &self.store else {
            return;
        };
        let sessions: Vec<StoredSession> = all.iter().map(Live::to_stored).collect();
        let Ok(text) = session_file::render(&sessions) else {
            return;
        };

        let mut stored = self.stored.lock().unwrap_or_else(PoisonError::into_inner);
        if *stored == text {
            return;
        }
        // If the file cannot be written, the sessions are missing after a restart. They can
        // still be taken up through "new session". The next change tries again.
        if store.file_system.write_text(&store.file, &text).is_ok() {
            *stored = text;
        }
    }

    /// Hands the answer to a request to Claude Code and shows the session's new state.
    fn answer(
        &self,
        live: &mut Live,
        request_id: &str,
        reply: &str,
        from: usize,
    ) -> Result<(), SessionError> {
        live.requests.remove(request_id);
        let sent = match live.process.as_mut() {
            Some(process) => process.send_line(reply).is_ok(),
            None => false,
        };

        if !live.conversation.has_open_request() && live.session.state == SessionState::NeedsYou {
            live.session.state = SessionState::Working;
        }
        self.announce_from(live, from);
        self.announce(live);

        if sent {
            Ok(())
        } else {
            Err(SessionError::NotDelivered)
        }
    }

    /// Hands the message to Claude Code, starting its process if none is running.
    fn deliver(self: &Arc<Self>, live: &mut Live, message: &Outgoing) {
        // It was meant for the turn before this message.
        live.session.suggestion = None;
        let shown = message.shown();
        let from = live.conversation.push(Entry::User {
            text: shown.clone(),
            sent_seconds: Some((self.now)()),
            pastes: message.pastes.clone(),
            images: message.kept_images(),
        });
        if live.session.title.is_none() {
            live.session.title = Some(shorten(&shown, TITLE_LENGTH));
        }

        let sent = self
            .ensure_process(live)
            .and_then(|process| process.send_line(&message.line()));

        match sent {
            Ok(()) => {
                live.has_transcript = true;
                live.session.state = SessionState::Working;
                live.session.turn_tokens = 0;
            }
            Err(error) => {
                live.process = None;
                live.session.state = SessionState::Resting;
                live.conversation.push(Entry::Notice {
                    notice: Notice::StartFailed {
                        reason: error.to_string(),
                    },
                });
            }
        }

        self.announce_from(live, from);
        self.announce(live);
    }

    fn ensure_process<'a>(
        self: &Arc<Self>,
        live: &'a mut Live,
    ) -> std::io::Result<&'a mut Box<dyn ClaudeProcess>> {
        if live.process.is_none() {
            live.process_number += 1;

            let launch = Launch {
                folder: live.folder.clone(),
                session_id: live.session.id.clone(),
                resume: live.has_transcript,
                config_folder: self.config_folder(live),
                permission_mode: live.wanted_mode(),
                model: live.wanted_model(),
                added_prompt: self.added_prompt.get().cloned(),
            };
            let shared = Arc::downgrade(self);
            let session_id = live.session.id.clone();
            let process_number = live.process_number;
            let on_output = Box::new(move |output| {
                Shared::take_output(&shared, &session_id, process_number, &output);
            });

            live.process = Some(self.launcher.launch(&launch, on_output)?);
        }

        live.process
            .as_mut()
            .ok_or_else(|| std::io::Error::other("no process"))
    }

    /// Takes in what the program in a terminal wrote. Runs on the thread that reads it.
    fn take_terminal_output(
        shared: &Weak<Shared>,
        session_id: &str,
        process_number: u64,
        output: &TerminalOutput,
    ) {
        let Some(shared) = shared.upgrade() else {
            return;
        };
        let mut all = shared.lock();
        let Some(live) = find(&mut all, session_id) else {
            return;
        };
        if live.process_number != process_number {
            return;
        }

        match output {
            TerminalOutput::Bytes(bytes) => {
                drop(all);
                shared.events.terminal_output(session_id, bytes);
            }
            TerminalOutput::Ended => {
                let ended = shared.terminal_ended(live);
                shared.persist(&all);
                drop(all);
                drop(ended);
                shared.show_history(session_id);
            }
        }
    }

    /// The session comes back from its terminal: it rests, and its conversation is to be read
    /// anew from the transcript, with what happened in the terminal. Gives the terminal
    /// back, to be dropped once the lock is free; [`Shared::show_history`] follows then.
    fn terminal_ended(&self, live: &mut Live) -> Option<Box<dyn Terminal>> {
        let terminal = live.terminal.take();
        live.process_number += 1;
        live.session.state = SessionState::Resting;

        live.conversation = Conversation::in_folder(&live.folder);
        live.requests.clear();
        live.history_pending = true;
        live.session.details.update(
            &self
                .transcripts_of(live)
                .details(&live.folder, &live.session.id),
        );

        self.announce(live);

        terminal
    }

    /// Takes in what a process printed. Runs on the thread that reads the process.
    fn take_output(shared: &Weak<Shared>, session_id: &str, process_number: u64, output: &Output) {
        // Tower is closing, or the session was closed: nobody wants the output.
        let Some(shared) = shared.upgrade() else {
            return;
        };
        // Without the lock: the editor may have to save first.
        let answer = shared.tell_who_edits(session_id, output);

        let mut all = shared.lock();
        let Some(live) = find_running(&mut all, session_id) else {
            return;
        };
        if live.process_number != process_number {
            return;
        }
        if let Some(answer) = answer {
            // A process that takes no answer is about to end, and says so itself.
            if let Some(process) = live.process.as_mut() {
                let _ = process.send_line(&answer);
            }
            return;
        }
        // What the process says happens now: a tool call notes when it began and ended.
        live.conversation.at(Some((shared.now)()));

        let mut due = Vec::new();
        match output {
            Output::Line(printed) => {
                let events = claude_stream::parse(printed);
                for event in &events {
                    shared.take_event(live, event);
                }
                // After each tool call that is done, its worktrees may hold more (S2).
                let tool_done = events
                    .iter()
                    .any(|event| matches!(event, StreamEvent::ToolResult { .. }));
                if tool_done {
                    due = due_worktrees(live);
                }
            }
            Output::Ended => shared.process_ended(live),
        }
        let id = live.session.id.clone();
        shared.persist(&all);
        if due.is_empty() {
            return;
        }

        // Git takes a moment: the other sessions are not held up meanwhile.
        drop(all);
        let read = shared.read_worktrees(due);
        let mut all = shared.lock();
        let Some(live) = find(&mut all, &id) else {
            return;
        };
        if let Some(from) = show_worktrees(live, read) {
            shared.announce_from(live, from);
        }
    }

    /// Tells the editor when Claude is about to write and when it is done. Gives the answer
    /// Claude Code waits for, if the output is such a question.
    fn tell_who_edits(&self, session_id: &str, output: &Output) -> Option<String> {
        let editor = self.claude_writes.get();
        let line = match output {
            Output::Line(line) => line,
            Output::Ended => {
                if let Some(editor) = editor {
                    editor.over(session_id);
                }
                return None;
            }
        };

        if let Some(hook) = claude_stream::hook(line) {
            if let Some(editor) = editor {
                match hook.moment {
                    HookMoment::Before => {
                        editor.before(session_id, &hook.call, hook.file.as_deref());
                    }
                    HookMoment::After => editor.after(session_id, &hook.call),
                }
            }
            return Some(claude_stream::hook_answer_line(&hook.request_id));
        }

        // Most lines are pieces of an answer; those are not read twice.
        let may_end_a_call = line.contains("tool_result") || line.contains("aborted");
        if let Some(editor) = editor
            && may_end_a_call
        {
            for event in claude_stream::parse(line) {
                match event {
                    // Also for a call the user refused: no hook comes after that.
                    StreamEvent::ToolResult { id, .. } => editor.after(session_id, &id),
                    StreamEvent::Subagent { event, .. } => {
                        if let StreamEvent::ToolResult { id, .. } = *event {
                            editor.after(session_id, &id);
                        }
                    }
                    StreamEvent::TurnStopped => editor.over(session_id),
                    _ => {}
                }
            }
        }
        None
    }

    /// Reads the worktrees, without holding the lock.
    fn read_worktrees(&self, due: Vec<DueWorktree>) -> Vec<ReadWorktree> {
        let Some(reader) = self.worktree_reader.get() else {
            return Vec::new();
        };
        let now = (self.now)();

        due.into_iter()
            .map(|worktree| {
                let reading = reader.read(
                    Path::new(&worktree.shown.folder),
                    worktree.shown.start.as_deref(),
                    worktree.base.as_deref(),
                );
                ReadWorktree {
                    call: worktree.call,
                    now: worktree.shown.after(&reading, now),
                    base: reading.base,
                }
            })
            .collect()
    }

    /// Takes what an event says about the account or about which conversation the process
    /// works on. `true` if that is all the event says: it changes nothing a session shows.
    fn take_beside_the_conversation(&self, live: &mut Live, event: &StreamEvent) -> bool {
        match event {
            StreamEvent::Usage(report) => {
                let _ = self.take_usage(&live.account, report);
                true
            }
            StreamEvent::ConversationReset => {
                live.reset_pending = true;
                true
            }
            StreamEvent::Started { session_id } => {
                if live.reset_pending && *session_id != live.session.id {
                    self.renew(live, session_id);
                }
                true
            }
            _ => false,
        }
    }

    fn take_event(self: &Arc<Self>, live: &mut Live, event: &StreamEvent) {
        if self.take_beside_the_conversation(live, event) {
            return;
        }
        match event {
            StreamEvent::TaskStarted(task) => {
                live.tasks.retain(|known| known.id != task.id);
                live.tasks.push(task.clone());
                self.announce_tasks(live);
                self.show_task_at_its_call(live, event);
                return;
            }
            StreamEvent::TaskChanged {
                id,
                backgrounded,
                ended,
            } => {
                if *ended {
                    live.tasks.retain(|known| known.id != *id);
                } else if let Some(now) = backgrounded
                    && let Some(task) = live.tasks.iter_mut().find(|known| known.id == *id)
                {
                    task.backgrounded = *now;
                }
                self.announce_tasks(live);
                self.show_task_at_its_call(live, event);
                return;
            }
            _ => {}
        }
        if let StreamEvent::Commands(named) = event {
            self.take_commands(live, named);
            self.notice_a_turn_nobody_asked_for(live);
            return;
        }
        if let StreamEvent::ModeRefused { mode, .. } = event
            && !live.refused_modes.contains(mode)
        {
            live.refused_modes.push(*mode);
        }
        if let StreamEvent::Details(SessionDetails {
            permission_mode: Some(mode),
            ..
        }) = event
        {
            // The process is in this mode, so it does not refuse it.
            live.refused_modes.retain(|refused| refused != mode);
        }
        if let StreamEvent::Written { tokens } = event {
            live.session.turn_tokens = live.session.turn_tokens.saturating_add(*tokens);
            self.announce(live);
            return;
        }
        if let StreamEvent::Suggestion(text) = event {
            // It comes a moment after the turn: a message that waited may be on its way by
            // now, and then the suggestion is one for a turn that is already answered.
            if live.session.state == SessionState::YourTurn {
                live.session.suggestion = Some(text.clone());
                self.announce(live);
            }
            return;
        }
        if let StreamEvent::Details(said) = event {
            let mut said = said.clone();
            said.cost_milli_usd = said
                .cost_milli_usd
                .map(|cost| live.cost_before.saturating_add(cost));
            if live.session.details.update(&said) {
                self.announce(live);
            }
            return;
        }

        if let Some(from) = live.conversation.apply(event) {
            self.announce_from(live, from);
        }

        if let StreamEvent::Request {
            request_id, input, ..
        } = event
        {
            live.requests.insert(request_id.clone(), input.clone());
            live.session.state = SessionState::NeedsYou;
            self.announce(live);
        }

        if matches!(
            event,
            StreamEvent::TurnEnded { .. } | StreamEvent::TurnStopped
        ) {
            live.session.state = SessionState::YourTurn;
            self.drop_requests(live);

            let folder = live.folder.clone();
            if let Some(title) = self.transcripts_of(live).title(&folder, &live.session.id) {
                live.session.title = Some(shorten(&title, TITLE_LENGTH));
            }

            self.go_on(live);
        }
    }

    /// Hands Claude the next message that waits, if it is free for one. Tells in any case how
    /// the session is now.
    fn go_on(self: &Arc<Self>, live: &mut Live) {
        let next = match live.session.state {
            SessionState::YourTurn => live.waiting.next(),
            _ => None,
        };

        match next {
            Some(next) => self.deliver(live, &next),
            None => self.announce(live),
        }
    }

    /// The process is gone although nobody closed the session. The session stays; the next
    /// message starts a new process.
    fn process_ended(&self, live: &mut Live) {
        live.process = None;
        // Its work in the background went with it.
        live.tasks.clear();
        live.session.background.clear();
        live.cost_before = live.session.details.cost_milli_usd.unwrap_or(0);
        live.session.state = SessionState::Resting;

        self.drop_requests(live);
        let forgotten = live.conversation.forget_tasks();
        let settled = live.conversation.settle(ToolOutcome::Failed);
        let added = live.conversation.push(Entry::Notice {
            notice: Notice::ProcessEnded,
        });

        let changed = [forgotten, settled].into_iter().flatten().min();
        self.announce_from(live, changed.unwrap_or(added));
        self.announce(live);
    }

    /// Claude Code began a new conversation under `new_id` (`/clear`). The session goes on
    /// with it in its place: empty, without a title, cost and context from zero. The old
    /// conversation stays on the disk and can be resumed.
    fn renew(&self, live: &mut Live, new_id: &str) {
        let former_id = std::mem::replace(&mut live.session.id, new_id.to_string());
        live.former_ids.push(former_id.clone());
        live.reset_pending = false;

        live.session.title = None;
        live.session.suggestion = None;
        live.conversation = Conversation::in_folder(&live.folder);
        live.requests.clear();
        live.history_pending = false;
        // Claude Code writes the new transcript at once, so a new process resumes it.
        live.has_transcript = true;
        live.cost_before = 0;
        live.session.details.cost_milli_usd = None;
        live.session.details.context_tokens = None;

        live.show_waiting();
        self.events.session_renewed(&former_id, &live.session);
        self.announce_from(live, 0);
    }

    /// Claude Code names its commands at the start of every turn. If the user is next then,
    /// nobody sent a message: Claude Code began the turn itself, because work in the
    /// background ended and it goes on with what that brought (seen 2026-12-07).
    fn notice_a_turn_nobody_asked_for(&self, live: &mut Live) {
        if live.session.state != SessionState::YourTurn {
            return;
        }
        live.session.state = SessionState::Working;
        // It was meant for the turn before this one.
        live.session.suggestion = None;
        live.session.turn_tokens = 0;
        self.announce(live);
    }

    /// The tool call that started a subagent names it while it runs, so the user can stop
    /// it there.
    fn show_task_at_its_call(&self, live: &mut Live, event: &StreamEvent) {
        if let Some(from) = live.conversation.apply(event) {
            self.announce_from(live, from);
        }
    }

    /// Shows the work in the background as it is now, and says so if that changed.
    fn announce_tasks(&self, live: &mut Live) {
        let background: Vec<BackgroundTask> = live
            .tasks
            .iter()
            .filter(|task| task.backgrounded)
            .cloned()
            .collect();
        if background != live.session.background {
            live.session.background = background;
            self.announce(live);
        }
    }

    /// Nobody can answer the open requests any more.
    fn drop_requests(&self, live: &mut Live) {
        live.requests.clear();
        if let Some(from) = live.conversation.drop_open_requests() {
            self.announce_from(live, from);
        }
    }

    fn announce(&self, live: &mut Live) {
        live.show_waiting();
        self.events.session_changed(&live.session);
    }

    fn announce_from(&self, live: &Live, from: usize) {
        self.events.conversation_changed(&ConversationChange {
            session_id: live.session.id.clone(),
            from: u32::try_from(from).unwrap_or(u32::MAX),
            entries: self.told(live, live.conversation.entries()[from..].to_vec()),
        });
    }

    /// Entries of the session's conversation as they leave the core: what depends on the
    /// account the session runs on is filled in.
    fn told(&self, live: &Live, entries: Vec<Entry>) -> Vec<Entry> {
        match self.config_folder(live) {
            Some(folder) => crate::conversation::on_config_folder(entries, &folder),
            None => entries,
        }
    }
}

impl Live {
    /// Takes in the conversation so far as it was read from the transcript.
    fn take_history(&mut self, history: Vec<Entry>) {
        self.history_pending = false;
        for entry in history {
            self.conversation.push(entry);
        }
    }

    /// A session as it is after a restart: resting, without a process.
    fn restored(stored: StoredSession) -> Self {
        Self {
            session: Session {
                id: stored.id,
                project_path: stored.project.to_string_lossy().into_owned(),
                title: stored.title,
                state: SessionState::Resting,
                queued: Vec::new(),
                queued_images: Vec::new(),
                edited: None,
                details: SessionDetails {
                    model: stored.model.clone(),
                    ..SessionDetails::default()
                },
                background: Vec::new(),
                turn_tokens: 0,
                pinned: stored.pinned,
                muted: stored.muted,
                suggestion: None,
            },
            conversation: Conversation::in_folder(&stored.project),
            folder: stored.project,
            account: stored.account,
            waiting: Waiting::default(),
            requests: HashMap::new(),
            process: None,
            terminal: None,
            process_number: 0,
            has_transcript: stored.started,
            history_pending: stored.started,
            reset_pending: false,
            former_ids: Vec::new(),
            cost_before: 0,
            commands: Vec::new(),
            tasks: Vec::new(),
            refused_modes: Vec::new(),
            worktree_bases: HashMap::new(),
            model: stored.model,
        }
    }

    /// The session shows its waiting messages as they are now.
    fn show_waiting(&mut self) {
        self.session.queued = self.waiting.shown();
        self.session.queued_images = self.waiting.image_ids();
        self.session.edited = self.waiting.edited();
    }

    fn to_stored(&self) -> StoredSession {
        StoredSession {
            id: self.session.id.clone(),
            project: self.folder.clone(),
            title: self.session.title.clone(),
            started: self.has_transcript,
            pinned: self.session.pinned,
            muted: self.session.muted,
            account: self.account.clone(),
            model: self.model.clone(),
        }
    }

    /// The permission mode a new process of the session starts in: the one the session
    /// shows, if Tower offers it. Otherwise Claude Code's settings decide.
    fn wanted_mode(&self) -> Option<PermissionMode> {
        self.session
            .details
            .permission_mode
            .filter(|mode| PermissionMode::OFFERED.contains(mode))
    }

    /// The model a new process of the session starts with: the one the session shows, as it
    /// may have changed since, or else the one the user chose at the start. Only for a
    /// session started with a chosen model; otherwise Claude Code's settings decide.
    fn wanted_model(&self) -> Option<String> {
        let chosen = self.model.as_ref()?;
        let shown = self
            .session
            .details
            .model
            .clone()
            .filter(|model| model.starts_with("claude-"));
        Some(shown.unwrap_or_else(|| chosen.clone()))
    }

    /// Claude is working, or waits for the user in the middle of a turn.
    fn at_work(&self) -> bool {
        matches!(
            self.session.state,
            SessionState::Working | SessionState::NeedsYou
        )
    }
}

fn find<'a>(all: &'a mut [Live], session_id: &str) -> Option<&'a mut Live> {
    all.iter_mut().find(|live| live.session.id == session_id)
}

/// The worktrees of the session, to be read.
fn due_worktrees(live: &Live) -> Vec<DueWorktree> {
    live.conversation
        .worktrees()
        .into_iter()
        .map(|(call, shown)| DueWorktree {
            base: live.worktree_bases.get(&call).cloned(),
            call,
            shown,
        })
        .collect()
}

/// Shows the worktrees as they were read and keeps the commit each is compared with. Returns
/// the position of the first call whose card changed.
fn show_worktrees(live: &mut Live, read: Vec<ReadWorktree>) -> Option<usize> {
    let mut first = None;
    for worktree in read {
        if let Some(base) = worktree.base {
            live.worktree_bases.insert(worktree.call.clone(), base);
        }
        let changed = live
            .conversation
            .show_worktree(&worktree.call, worktree.now);
        if let Some(position) = changed {
            first = Some(first.map_or(position, |known: usize| known.min(position)));
        }
    }

    first
}

/// The session a process works for, which may have had this id before (`/clear`).
fn find_running<'a>(all: &'a mut [Live], session_id: &str) -> Option<&'a mut Live> {
    all.iter_mut().find(|live| {
        live.session.id == session_id || live.former_ids.iter().any(|id| id == session_id)
    })
}

/// One line of at most `length` characters.
fn shorten(text: &str, length: usize) -> String {
    let one_line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if one_line.chars().count() <= length {
        return one_line;
    }

    let mut shortened: String = one_line.chars().take(length - 1).collect();
    shortened.push('…');
    shortened
}

/// Stand-ins for Claude Code and for the UI, for tests and for the UI's example data.
pub mod testing {
    use std::sync::{Arc, Mutex, PoisonError};

    use super::{ConversationChange, Session, SessionEvents};
    use crate::claude_process::{ClaudeLauncher, ClaudeProcess, Launch, OnOutput, Output};
    use crate::claude_question::Question;
    use crate::usage::AccountUsage;

    /// Starts no process. It records what would have been started and sent, and the test
    /// plays the part of Claude Code through [`FakeClaude::print`] and [`FakeClaude::end`].
    #[derive(Default)]
    pub struct FakeClaude {
        state: Arc<Mutex<FakeState>>,
    }

    #[derive(Default)]
    struct FakeState {
        launches: Vec<Launch>,
        sent: Vec<String>,
        outputs: Vec<Arc<Mutex<OnOutput>>>,
        refuse: bool,
        /// What a question outside of a session is answered with.
        answer: String,
        asked: Vec<Question>,
    }

    impl FakeClaude {
        pub fn new() -> Self {
            Self::default()
        }

        /// From now on no process can be started.
        pub fn refuse_to_start(&self) {
            self.lock().refuse = true;
        }

        /// From now on a question outside of a session gets this answer.
        pub fn answer_with(&self, answer: &str) {
            self.lock().answer = answer.to_string();
        }

        /// Every question that was asked outside of a session.
        pub fn asked(&self) -> Vec<Question> {
            self.lock().asked.clone()
        }

        /// Every process that was started.
        pub fn launches(&self) -> Vec<Launch> {
            self.lock().launches.clone()
        }

        /// Every line that was sent to a process.
        pub fn sent(&self) -> Vec<String> {
            self.lock().sent.clone()
        }

        /// The process started last prints this line.
        pub fn print(&self, line: &str) {
            self.output(Output::Line(line.to_string()));
        }

        /// The process started last ends.
        pub fn end(&self) {
            self.output(Output::Ended);
        }

        fn output(&self, output: Output) {
            // Released before the call: the receiver may start the next process.
            let on_output = self.lock().outputs.last().cloned();
            if let Some(on_output) = on_output {
                (on_output.lock().unwrap_or_else(PoisonError::into_inner))(output);
            }
        }

        fn lock(&self) -> std::sync::MutexGuard<'_, FakeState> {
            self.state.lock().unwrap_or_else(PoisonError::into_inner)
        }
    }

    impl ClaudeLauncher for FakeClaude {
        fn launch(
            &self,
            launch: &Launch,
            on_output: OnOutput,
        ) -> std::io::Result<Box<dyn ClaudeProcess>> {
            let mut state = self.lock();
            if state.refuse {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    "claude not found",
                ));
            }

            state.launches.push(launch.clone());
            state.outputs.push(Arc::new(Mutex::new(on_output)));

            Ok(Box::new(FakeProcess {
                state: self.state.clone(),
            }))
        }

        fn ask(&self, question: &Question) -> std::io::Result<String> {
            let mut state = self.lock();
            if state.refuse {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    "claude not found",
                ));
            }

            state.asked.push(question.clone());

            Ok(state.answer.clone())
        }
    }

    struct FakeProcess {
        state: Arc<Mutex<FakeState>>,
    }

    impl ClaudeProcess for FakeProcess {
        fn send_line(&mut self, line: &str) -> std::io::Result<()> {
            self.state
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .sent
                .push(line.to_string());
            Ok(())
        }
    }

    /// Records what the UI would have been told.
    #[derive(Default)]
    pub struct RecordedEvents {
        pub sessions: Mutex<Vec<Session>>,
        pub conversations: Mutex<Vec<ConversationChange>>,
        pub closed: Mutex<Vec<String>>,
        /// The former id and the session of each renewal.
        pub renewed: Mutex<Vec<(String, Session)>>,
        pub usage: Mutex<Vec<AccountUsage>>,
        /// What the terminals wrote, as text, in one piece.
        pub terminal: Mutex<String>,
    }

    impl SessionEvents for RecordedEvents {
        fn session_changed(&self, session: &Session) {
            self.sessions
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push(session.clone());
        }

        fn conversation_changed(&self, change: &ConversationChange) {
            self.conversations
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push(change.clone());
        }

        fn session_closed(&self, session_id: &str) {
            self.closed
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push(session_id.to_string());
        }

        fn session_renewed(&self, former_id: &str, session: &Session) {
            self.renewed
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push((former_id.to_string(), session.clone()));
        }

        fn usage_changed(&self, usage: &AccountUsage) {
            self.usage
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push(usage.clone());
        }

        fn terminal_output(&self, _session_id: &str, bytes: &[u8]) {
            self.terminal
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push_str(&String::from_utf8_lossy(bytes));
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicU32, Ordering};

    use super::testing::{FakeClaude, RecordedEvents};
    use super::*;
    use crate::file_system::MemoryFileSystem;
    use crate::running_sessions::FixedRunningSessions;
    use crate::terminal::FakeTerminals;

    const TEXT: &str =
        r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Hi."}]}}"#;
    /// The time the tests' clock always shows.
    const NOW: u32 = 1_796_562_000;
    const DONE: &str = r#"{"type":"result","subtype":"success","is_error":false}"#;

    struct Setup {
        sessions: Sessions,
        claude: Arc<FakeClaude>,
        events: Arc<RecordedEvents>,
        files: Arc<MemoryFileSystem>,
    }

    fn setup() -> Setup {
        let claude = Arc::new(FakeClaude::new());
        let events = Arc::new(RecordedEvents::default());
        let files = Arc::new(MemoryFileSystem::new());
        let transcripts = Arc::new(ResumableSessions::new(
            files.clone(),
            Arc::new(FixedRunningSessions::default()),
            PathBuf::from("/home/me/.claude"),
        ));
        let counter = AtomicU32::new(0);
        let new_id: NewSessionId =
            Arc::new(move || format!("id-{}", counter.fetch_add(1, Ordering::SeqCst) + 1));

        let sessions = Sessions::new(
            claude.clone(),
            events.clone(),
            transcripts,
            new_id,
            Arc::new(|| NOW),
        );
        Setup {
            sessions,
            claude,
            events,
            files,
        }
    }

    fn state(setup: &Setup, id: &str) -> SessionState {
        setup
            .sessions
            .list()
            .into_iter()
            .find(|session| session.id == id)
            .unwrap()
            .state
    }

    /// Writes down what the editor is told about Claude's writing.
    #[derive(Default)]
    struct WatchedWrites(Mutex<Vec<String>>);

    impl ClaudeWrites for WatchedWrites {
        fn before(&self, session: &str, call: &str, file: Option<&Path>) {
            let file = file.map_or("any".into(), Path::to_string_lossy);
            self.note(format!("before {session} {call} {file}"));
        }

        fn after(&self, session: &str, call: &str) {
            self.note(format!("after {session} {call}"));
        }

        fn over(&self, session: &str) {
            self.note(format!("over {session}"));
        }
    }

    impl WatchedWrites {
        fn note(&self, what: String) {
            self.0.lock().unwrap().push(what);
        }
    }

    /// A session at work whose writing is watched.
    fn writing() -> (Setup, Arc<WatchedWrites>) {
        let setup = setup();
        let writes = Arc::new(WatchedWrites::default());
        setup.sessions.tell_when_claude_writes(writes.clone());
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Los").unwrap();
        (setup, writes)
    }

    const BEFORE_EDIT: &str = r#"{"type":"control_request","request_id":"h1","request":{"subtype":"hook_callback","callback_id":"tower-before-write","tool_use_id":"t1","input":{"cwd":"/work/tower","tool_name":"Edit","tool_input":{"file_path":"/work/tower/a.rs"}}}}"#;

    #[test]
    fn claude_is_let_to_a_file_after_the_editor_was_told() {
        let (setup, writes) = writing();

        setup.claude.print(BEFORE_EDIT);

        assert_eq!(
            *writes.0.lock().unwrap(),
            ["before id-1 t1 /work/tower/a.rs"]
        );
        let answer = last_sent(&setup);
        assert_eq!(answer["type"], "control_response");
        assert_eq!(answer["response"]["request_id"], "h1");
        assert_eq!(answer["response"]["response"], serde_json::json!({}));
        assert_eq!(state(&setup, "id-1"), SessionState::Working);
    }

    #[test]
    fn claude_is_answered_without_an_editor_too() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Los").unwrap();

        setup.claude.print(BEFORE_EDIT);

        assert_eq!(last_sent(&setup)["response"]["request_id"], "h1");
    }

    #[test]
    fn the_editor_hears_of_the_end_of_a_call_also_if_it_was_refused_or_a_subagents() {
        let (setup, writes) = writing();

        setup.claude.print(r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","is_error":true,"content":"nein"}]}}"#);
        setup.claude.print(r#"{"type":"user","parent_tool_use_id":"a1","message":{"content":[{"type":"tool_result","tool_use_id":"t2","content":"ok"}]}}"#);

        assert_eq!(
            *writes.0.lock().unwrap(),
            ["after id-1 t1", "after id-1 t2"]
        );
    }

    #[test]
    fn the_editor_hears_when_a_process_is_gone_also_of_a_closed_session() {
        let (setup, writes) = writing();
        setup.sessions.close("id-1", true).unwrap();

        setup.claude.end();

        assert_eq!(*writes.0.lock().unwrap(), ["over id-1"]);
    }

    #[test]
    fn a_fresh_session_rests_has_no_title_and_starts_no_process() {
        let setup = setup();

        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        assert_eq!(session.id, "id-1");
        assert_eq!(session.project_path, "/work/tower");
        assert_eq!(session.title, None);
        assert_eq!(session.state, SessionState::Resting);
        assert_eq!(setup.claude.launches(), []);
        assert_eq!(setup.sessions.list(), [session]);
    }

    #[test]
    fn the_first_message_starts_the_process_in_the_project_folder() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        setup.sessions.send(&session.id, "Hello").unwrap();

        assert_eq!(
            setup.claude.launches(),
            [Launch {
                folder: PathBuf::from("/work/tower"),
                session_id: "id-1".to_string(),
                resume: false,
                config_folder: None,
                permission_mode: None,
                model: None,
                added_prompt: None,
            }]
        );
        assert_eq!(
            setup.claude.sent(),
            [r#"{"message":{"content":"Hello","role":"user"},"type":"user"}"#]
        );
        assert_eq!(state(&setup, &session.id), SessionState::Working);
    }

    #[test]
    fn a_process_gets_what_is_added_to_the_system_prompt() {
        let mut setup = setup();
        setup.sessions = setup.sessions.with_added_prompt("Draw.".to_string());
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        setup.sessions.send(&session.id, "Hello").unwrap();

        let launches = setup.claude.launches();
        assert_eq!(launches[0].added_prompt.as_deref(), Some("Draw."));
    }

    #[test]
    fn a_session_is_named_after_its_first_message() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        setup
            .sessions
            .send(&session.id, "Fix the\nlogin  bug")
            .unwrap();
        setup.sessions.send(&session.id, "And more").unwrap();

        assert_eq!(
            setup.sessions.list()[0].title.as_deref(),
            Some("Fix the login bug")
        );
    }

    #[test]
    fn the_answer_comes_into_the_conversation_and_the_user_is_next() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.claude.print(TEXT);
        setup.claude.print(DONE);

        assert_eq!(
            setup.sessions.conversation(&session.id).unwrap(),
            [
                Entry::User {
                    text: "Hello".to_string(),
                    sent_seconds: Some(NOW),
                    pastes: Vec::new(),
                    images: Vec::new(),
                },
                Entry::Assistant {
                    text: "Hi.".to_string(),
                    streaming: false
                },
            ]
        );
        assert_eq!(state(&setup, &session.id), SessionState::YourTurn);
    }

    #[test]
    fn the_ui_is_told_each_change_of_the_conversation() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.claude.print(TEXT);

        let changes = setup.events.conversations.lock().unwrap();
        assert_eq!(changes.len(), 2);
        assert_eq!(changes[0].from, 0);
        assert_eq!(changes[1].from, 1);
        assert_eq!(
            changes[1].entries,
            [Entry::Assistant {
                text: "Hi.".to_string(),
                streaming: false
            }]
        );
    }

    #[test]
    fn a_second_message_uses_the_running_process() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "One").unwrap();
        setup.claude.print(DONE);

        setup.sessions.send(&session.id, "Two").unwrap();

        assert_eq!(setup.claude.launches().len(), 1);
        assert_eq!(setup.claude.sent().len(), 2);
    }

    #[test]
    fn a_message_written_while_claude_works_waits_for_the_end_of_the_turn() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "One").unwrap();

        setup.sessions.send(&session.id, "Two").unwrap();
        setup.sessions.send(&session.id, "Three").unwrap();

        assert_eq!(setup.claude.sent().len(), 1);
        assert_eq!(setup.sessions.list()[0].queued, ["Two", "Three"]);

        setup.claude.print(DONE);

        assert_eq!(setup.claude.sent().len(), 2);
        assert_eq!(setup.sessions.list()[0].queued, ["Three"]);
        assert_eq!(state(&setup, &session.id), SessionState::Working);
        assert_eq!(setup.sessions.conversation(&session.id).unwrap().len(), 2);
    }

    #[test]
    fn a_waiting_message_can_be_taken_back() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "One").unwrap();
        setup.sessions.send(&session.id, "Two").unwrap();
        setup.sessions.send(&session.id, "Three").unwrap();

        setup
            .sessions
            .withdraw_queued(&session.id, 0, "Two")
            .unwrap();

        assert_eq!(setup.sessions.list()[0].queued, ["Three"]);

        setup.claude.print(DONE);

        assert_eq!(setup.claude.sent().len(), 2);
        assert_eq!(setup.sessions.list()[0].queued, [] as [String; 0]);
    }

    #[test]
    fn a_message_claude_got_meanwhile_is_not_taken_back_in_its_place() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "One").unwrap();
        setup.sessions.send(&session.id, "Two").unwrap();
        setup.sessions.send(&session.id, "Three").unwrap();
        setup.claude.print(DONE);

        // The user still saw "Two" first in the line.
        setup
            .sessions
            .withdraw_queued(&session.id, 0, "Two")
            .unwrap();

        assert_eq!(setup.sessions.list()[0].queued, ["Three"]);
    }

    #[test]
    fn a_waiting_message_that_is_moved_goes_out_in_its_new_turn() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        for text in ["One", "Two", "Three", "Four"] {
            setup.sessions.send(&session.id, text).unwrap();
        }

        setup
            .sessions
            .move_queued(&session.id, 2, "Four", 0)
            .unwrap();
        assert_eq!(setup.sessions.list()[0].queued, ["Four", "Two", "Three"]);

        setup.claude.print(DONE);

        assert_eq!(setup.sessions.list()[0].queued, ["Two", "Three"]);
        assert!(setup.claude.sent().last().unwrap().contains("Four"));
    }

    #[test]
    fn a_message_moved_past_the_end_is_the_last_one() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        for text in ["One", "Two", "Three"] {
            setup.sessions.send(&session.id, text).unwrap();
        }

        setup
            .sessions
            .move_queued(&session.id, 0, "Two", 9)
            .unwrap();

        assert_eq!(setup.sessions.list()[0].queued, ["Three", "Two"]);
    }

    #[test]
    fn a_line_that_moved_on_meanwhile_keeps_its_order() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        for text in ["One", "Two", "Three", "Four"] {
            setup.sessions.send(&session.id, text).unwrap();
        }
        setup.claude.print(DONE);

        // The user still saw "Two" first in the line.
        setup
            .sessions
            .move_queued(&session.id, 0, "Two", 2)
            .unwrap();

        assert_eq!(setup.sessions.list()[0].queued, ["Three", "Four"]);
    }

    #[test]
    fn moving_a_message_needs_a_known_session() {
        let setup = setup();

        assert!(matches!(
            setup.sessions.move_queued("nobody", 0, "Two", 1),
            Err(SessionError::UnknownSession)
        ));
    }

    #[test]
    fn taking_back_a_message_needs_a_known_session() {
        let setup = setup();

        assert!(matches!(
            setup.sessions.withdraw_queued("nobody", 0, "Two"),
            Err(SessionError::UnknownSession)
        ));
    }

    const SUGGESTED: &str = r#"{"type":"prompt_suggestion","suggestion":"Take the first way"}"#;

    #[test]
    fn what_claude_code_suggests_after_a_turn_stands_at_the_session_until_the_next_message() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "One").unwrap();
        setup.claude.print(DONE);

        setup.claude.print(SUGGESTED);

        assert_eq!(
            setup.sessions.list()[0].suggestion.as_deref(),
            Some("Take the first way")
        );

        setup.sessions.send(&session.id, "Two").unwrap();

        assert_eq!(setup.sessions.list()[0].suggestion, None);
    }

    #[test]
    fn a_suggestion_that_comes_while_claude_works_again_is_dropped() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "One").unwrap();
        setup.sessions.send(&session.id, "Two").unwrap();
        setup.claude.print(DONE);

        setup.claude.print(SUGGESTED);

        assert_eq!(state(&setup, &session.id), SessionState::Working);
        assert_eq!(setup.sessions.list()[0].suggestion, None);
    }

    #[test]
    fn a_resumed_session_shows_its_conversation_and_goes_on_from_its_transcript() {
        let setup = setup();
        setup.files.add_file(
            "/home/me/.claude/projects/-work-tower/abc.jsonl",
            "{\"type\":\"user\",\"message\":{\"content\":\"Earlier question\"}}\n\
             {\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"Earlier answer\"}]}}\n",
        );

        let session = setup
            .sessions
            .resume(Path::new("/work/tower"), "abc", "Earlier");

        assert_eq!(session.title.as_deref(), Some("Earlier"));
        assert_eq!(setup.sessions.conversation("abc").unwrap().len(), 2);
        assert_eq!(setup.claude.launches(), []);

        setup.sessions.send("abc", "Go on").unwrap();

        assert!(setup.claude.launches()[0].resume);
    }

    #[test]
    fn resuming_a_session_that_is_open_returns_that_session() {
        let setup = setup();
        setup
            .sessions
            .resume(Path::new("/work/tower"), "abc", "Earlier");

        setup
            .sessions
            .resume(Path::new("/work/tower"), "abc", "Earlier");

        assert_eq!(setup.sessions.list().len(), 1);
    }

    #[test]
    fn a_process_that_ends_by_itself_leaves_a_notice_and_the_next_message_starts_a_new_one() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "One").unwrap();

        setup.claude.end();

        let conversation = setup.sessions.conversation(&session.id).unwrap();
        assert_eq!(
            conversation.last(),
            Some(&Entry::Notice {
                notice: Notice::ProcessEnded
            })
        );
        assert_eq!(state(&setup, &session.id), SessionState::Resting);

        setup.sessions.send(&session.id, "Two").unwrap();

        assert_eq!(setup.claude.launches().len(), 2);
        assert!(setup.claude.launches()[1].resume);
        assert_eq!(state(&setup, &session.id), SessionState::Working);
    }

    #[test]
    fn a_process_that_cannot_be_started_leaves_a_notice_and_the_session_stays() {
        let setup = setup();
        setup.claude.refuse_to_start();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        setup.sessions.send(&session.id, "Hello").unwrap();

        let conversation = setup.sessions.conversation(&session.id).unwrap();
        assert!(matches!(
            conversation.last(),
            Some(Entry::Notice {
                notice: Notice::StartFailed { .. }
            })
        ));
        assert_eq!(state(&setup, &session.id), SessionState::Resting);
    }

    #[test]
    fn a_turn_that_fails_leaves_a_notice_and_the_user_is_next() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup
            .claude
            .print(r#"{"type":"result","is_error":true,"result":"Limit reached"}"#);

        let conversation = setup.sessions.conversation(&session.id).unwrap();
        assert_eq!(
            conversation.last(),
            Some(&Entry::Notice {
                notice: Notice::TurnFailed {
                    reason: "Limit reached".to_string()
                }
            })
        );
        assert_eq!(state(&setup, &session.id), SessionState::YourTurn);
    }

    #[test]
    fn takes_the_title_claude_code_gave_the_session() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.files.add_file(
            "/home/me/.claude/projects/-work-tower/id-1.jsonl",
            "{\"type\":\"ai-title\",\"aiTitle\":\"Greeting\"}\n",
        );

        setup.claude.print(DONE);

        assert_eq!(setup.sessions.list()[0].title.as_deref(), Some("Greeting"));
    }

    const PERMISSION: &str = r#"{"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Write","input":{"file_path":"/a","content":"x"}}}"#;
    const QUESTIONS: &str = r#"{"type":"control_request","request_id":"q1","request":{"subtype":"can_use_tool","tool_name":"AskUserQuestion","input":{"questions":[{"question":"Which one?","header":"One","multiSelect":false,"options":[{"label":"A","description":""},{"label":"B","description":""}]},{"question":"Which ones?","header":"Many","multiSelect":true,"options":[{"label":"X","description":""},{"label":"Y","description":""}]}]}}}"#;

    fn asking(line: &str) -> (Setup, String) {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(line);
        (setup, session.id)
    }

    fn last_sent(setup: &Setup) -> Value {
        serde_json::from_str(setup.claude.sent().last().unwrap()).unwrap()
    }

    #[test]
    fn a_request_makes_the_session_need_the_user() {
        let (setup, id) = asking(PERMISSION);

        assert_eq!(state(&setup, &id), SessionState::NeedsYou);
        assert!(matches!(
            setup.sessions.conversation(&id).unwrap().last(),
            Some(Entry::Permission { .. })
        ));
    }

    #[test]
    fn allowing_hands_the_tools_input_back_and_claude_works_on() {
        let (setup, id) = asking(PERMISSION);

        setup.sessions.decide_permission(&id, "r1", true).unwrap();

        assert_eq!(
            last_sent(&setup)["response"],
            json!({"subtype": "success", "request_id": "r1",
                "response": {"behavior": "allow", "updatedInput": {"file_path": "/a", "content": "x"}}})
        );
        assert_eq!(state(&setup, &id), SessionState::Working);
    }

    #[test]
    fn denying_tells_claude_so() {
        let (setup, id) = asking(PERMISSION);

        setup.sessions.decide_permission(&id, "r1", false).unwrap();

        assert_eq!(
            last_sent(&setup)["response"]["response"]["behavior"],
            "deny"
        );
        assert_eq!(state(&setup, &id), SessionState::Working);
    }

    #[test]
    fn a_request_is_answered_only_once() {
        let (setup, id) = asking(PERMISSION);
        setup.sessions.decide_permission(&id, "r1", true).unwrap();

        let again = setup.sessions.decide_permission(&id, "r1", false);

        assert_eq!(again, Err(SessionError::UnknownRequest));
        assert_eq!(
            setup.sessions.decide_permission(&id, "r9", true),
            Err(SessionError::UnknownRequest)
        );
    }

    #[test]
    fn the_session_needs_the_user_until_every_request_is_answered() {
        let (setup, id) = asking(PERMISSION);
        setup.claude.print(QUESTIONS);

        setup.sessions.decide_permission(&id, "r1", true).unwrap();
        assert_eq!(state(&setup, &id), SessionState::NeedsYou);

        setup
            .sessions
            .answer_questions(&id, "q1", &[vec!["A".to_string()], vec!["X".to_string()]])
            .unwrap();
        assert_eq!(state(&setup, &id), SessionState::Working);
    }

    #[test]
    fn answers_go_back_with_the_questions_under_the_wording_of_each() {
        let (setup, id) = asking(QUESTIONS);

        setup
            .sessions
            .answer_questions(
                &id,
                "q1",
                &[
                    vec!["B".to_string()],
                    vec!["X".to_string(), "Y".to_string()],
                ],
            )
            .unwrap();

        let updated = &last_sent(&setup)["response"]["response"]["updatedInput"];
        assert_eq!(
            updated["answers"],
            json!({"Which one?": "B", "Which ones?": "X, Y"})
        );
        assert_eq!(updated["questions"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn answers_must_fit_the_questions() {
        let (setup, id) = asking(QUESTIONS);

        let too_few = setup
            .sessions
            .answer_questions(&id, "q1", &[vec!["A".to_string()]]);
        let blank = setup.sessions.answer_questions(
            &id,
            "q1",
            &[vec!["A".to_string()], vec!["  ".to_string()]],
        );

        assert_eq!(too_few, Err(SessionError::UnknownRequest));
        assert_eq!(blank, Err(SessionError::UnknownRequest));
        assert_eq!(state(&setup, &id), SessionState::NeedsYou);
        assert_eq!(setup.claude.sent().len(), 1);
    }

    #[test]
    fn a_message_written_while_a_request_is_open_waits() {
        let (setup, id) = asking(PERMISSION);

        setup.sessions.send(&id, "By the way").unwrap();

        assert_eq!(setup.sessions.list()[0].queued, ["By the way"]);
        assert_eq!(state(&setup, &id), SessionState::NeedsYou);
    }

    #[test]
    fn a_request_nobody_answered_is_dropped_when_the_process_ends() {
        let (setup, id) = asking(PERMISSION);

        setup.claude.end();

        assert_eq!(
            setup.sessions.decide_permission(&id, "r1", true),
            Err(SessionError::UnknownRequest)
        );
        assert_eq!(state(&setup, &id), SessionState::Resting);
        let conversation = setup.sessions.conversation(&id).unwrap();
        assert!(conversation.iter().any(|entry| matches!(
            entry,
            Entry::Permission {
                decision: crate::conversation::Decision::Dropped,
                ..
            }
        )));
    }

    const STORE: &str = "/home/me/.config/tower/sessions.toml";
    const USAGE_STORE: &str = "/home/me/.config/tower/usage.json";
    const COMMANDS_STORE: &str = "/home/me/.config/tower/slash-commands.json";

    /// Sessions that remember themselves in `files`, as after a (re)start of Tower.
    fn started_with(files: &Arc<MemoryFileSystem>, claude: &Arc<FakeClaude>) -> Sessions {
        let transcripts = Arc::new(ResumableSessions::new(
            files.clone(),
            Arc::new(FixedRunningSessions::default()),
            PathBuf::from("/home/me/.claude"),
        ));
        let counter = AtomicU32::new(0);

        Sessions::restored(
            claude.clone(),
            Arc::new(RecordedEvents::default()),
            transcripts,
            Arc::new(move || format!("id-{}", counter.fetch_add(1, Ordering::SeqCst) + 1)),
            Arc::new(|| NOW),
            SessionStore {
                file_system: files.clone(),
                file: PathBuf::from(STORE),
                usage_file: PathBuf::from(USAGE_STORE),
                commands_file: PathBuf::from(COMMANDS_STORE),
            },
        )
    }

    #[test]
    fn closing_takes_the_session_away_and_says_so() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        setup.sessions.close(&session.id, false).unwrap();

        assert_eq!(setup.sessions.list().len(), 0);
        assert_eq!(
            setup.events.closed.lock().unwrap().as_slice(),
            std::slice::from_ref(&session.id)
        );
        assert_eq!(
            setup.sessions.close(&session.id, false),
            Err(SessionError::UnknownSession)
        );
    }

    #[test]
    fn a_session_at_work_is_closed_only_on_the_users_word() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        assert_eq!(
            setup.sessions.close(&session.id, false),
            Err(SessionError::AtWork)
        );
        assert_eq!(setup.sessions.list().len(), 1);

        setup.sessions.close(&session.id, true).unwrap();
        assert_eq!(setup.sessions.list().len(), 0);
    }

    #[test]
    fn output_of_a_closed_session_is_ignored() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.sessions.close(&session.id, true).unwrap();

        setup.claude.print(TEXT);
        setup.claude.end();

        assert_eq!(setup.sessions.list().len(), 0);
    }

    #[test]
    fn counts_the_sessions_at_work() {
        let setup = setup();
        let working = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.start_fresh(Path::new("/work/tower"));
        assert_eq!(setup.sessions.at_work(), 0);

        setup.sessions.send(&working.id, "Hello").unwrap();
        assert_eq!(setup.sessions.at_work(), 1);

        setup.claude.print(DONE);
        assert_eq!(setup.sessions.at_work(), 0);
    }

    #[test]
    fn ending_all_processes_leaves_the_sessions_resting() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.sessions.end_processes();
        setup.claude.end();

        assert_eq!(state(&setup, &session.id), SessionState::Resting);
        assert_eq!(setup.sessions.conversation(&session.id).unwrap().len(), 1);
    }

    const USAGE: &str = r#"{"type":"rate_limit_event","rate_limit_info":{"unifiedWindows":{"five_hour":{"utilization":0.3,"resetsAt":1000},"seven_day":{"utilization":0.05,"resetsAt":9000}}}}"#;

    #[test]
    fn a_session_takes_the_name_the_user_gives_it_and_says_so() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        let renamed = setup.sessions.rename(&session.id, "Mein Name").unwrap();

        assert_eq!(renamed.title.as_deref(), Some("Mein Name"));
        assert_eq!(setup.sessions.list()[0].title.as_deref(), Some("Mein Name"));
        let announced = setup.events.sessions.lock().unwrap();
        assert_eq!(
            announced.last().unwrap().title.as_deref(),
            Some("Mein Name")
        );
    }

    #[test]
    fn the_name_of_the_user_stays_when_a_turn_ends() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.rename(&session.id, "Mein Name").unwrap();
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.claude.print(DONE);

        assert_eq!(setup.sessions.list()[0].title.as_deref(), Some("Mein Name"));
    }

    #[test]
    fn a_session_tower_does_not_have_cannot_be_renamed() {
        let setup = setup();

        assert_eq!(
            setup.sessions.rename("nobody", "Name"),
            Err(SessionError::UnknownSession)
        );
    }

    const ANSWER_WITH_USAGE: &str = r#"{"type":"assistant","message":{"model":"claude-fable-5-2","content":[],"usage":{"input_tokens":40000,"output_tokens":2000}}}"#;
    const DONE_WITH_COST: &str = r#"{"type":"result","subtype":"success","is_error":false,"total_cost_usd":0.25,"modelUsage":{"claude-fable-5-2":{"contextWindow":200000}}}"#;

    const WROTE_300: &str =
        r#"{"type":"stream_event","event":{"type":"message_delta","usage":{"output_tokens":300}}}"#;

    #[test]
    fn a_session_counts_the_tokens_of_its_turn_and_starts_anew_with_the_next_message() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.claude.print(WROTE_300);
        setup.claude.print(WROTE_300);

        assert_eq!(setup.sessions.list()[0].turn_tokens, 600);
        assert_eq!(
            setup
                .events
                .sessions
                .lock()
                .unwrap()
                .last()
                .unwrap()
                .turn_tokens,
            600
        );

        setup.claude.print(DONE_WITH_COST);
        assert_eq!(setup.sessions.list()[0].turn_tokens, 600);

        setup.sessions.send(&session.id, "More").unwrap();
        assert_eq!(setup.sessions.list()[0].turn_tokens, 0);
    }

    #[test]
    fn a_session_knows_its_model_context_and_cost_and_says_so() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.claude.print(ANSWER_WITH_USAGE);
        setup.claude.print(DONE_WITH_COST);

        let details = setup.sessions.list()[0].details.clone();
        assert_eq!(details.model.as_deref(), Some("claude-fable-5-2"));
        assert_eq!(details.context_tokens, Some(42_000));
        assert_eq!(details.context_window, Some(200_000));
        assert_eq!(details.cost_milli_usd, Some(250));
        let announced = setup.events.sessions.lock().unwrap();
        assert_eq!(announced.last().unwrap().details, details);
    }

    #[test]
    fn the_cost_of_a_new_process_is_added_to_that_of_the_ones_before() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(DONE_WITH_COST);
        setup.claude.end();
        setup.sessions.send(&session.id, "Again").unwrap();

        setup.claude.print(DONE_WITH_COST);

        assert_eq!(setup.sessions.list()[0].details.cost_milli_usd, Some(500));
    }

    fn with_terminal() -> (Setup, Arc<FakeTerminals>, Session) {
        let mut setup = setup();
        let terminals = Arc::new(FakeTerminals::default());
        setup.sessions = setup.sessions.with_terminals(terminals.clone());
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        (setup, terminals, session)
    }

    const SCREEN: TerminalSize = TerminalSize {
        rows: 30,
        columns: 100,
    };

    #[test]
    fn a_session_handed_to_a_terminal_goes_on_there_with_the_command() {
        let (setup, terminals, session) = with_terminal();
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(DONE);

        let opened = setup
            .sessions
            .open_terminal(&session.id, Some(" /mcp "), SCREEN)
            .unwrap();

        assert_eq!(opened.state, SessionState::InTerminal);
        let launch = &terminals.launches()[0];
        assert_eq!(launch.folder, Path::new("/work/tower"));
        assert_eq!(launch.session_id, session.id);
        assert!(launch.resume);
        assert_eq!(launch.command.as_deref(), Some("/mcp"));
        assert_eq!(launch.size, SCREEN);
    }

    #[test]
    fn a_session_without_a_transcript_begins_in_the_terminal() {
        let (setup, terminals, session) = with_terminal();

        setup
            .sessions
            .open_terminal(&session.id, None, SCREEN)
            .unwrap();

        assert!(!terminals.launches()[0].resume);
        assert_eq!(terminals.launches()[0].command, None);
    }

    #[test]
    fn a_session_claude_is_working_in_is_not_handed_to_a_terminal() {
        let (setup, terminals, session) = with_terminal();
        setup.sessions.send(&session.id, "Hello").unwrap();

        let opened = setup.sessions.open_terminal(&session.id, None, SCREEN);

        assert_eq!(opened, Err(SessionError::AtWork));
        assert_eq!(terminals.launches().len(), 0);
    }

    #[test]
    fn a_session_in_a_terminal_takes_no_messages_from_tower() {
        let (setup, _terminals, session) = with_terminal();
        setup
            .sessions
            .open_terminal(&session.id, None, SCREEN)
            .unwrap();

        let sent = setup.sessions.send(&session.id, "Hello");

        assert_eq!(sent, Err(SessionError::InTerminal));
        assert_eq!(setup.claude.launches().len(), 0);
    }

    #[test]
    fn the_terminal_gets_what_the_user_types_and_the_ui_what_the_program_writes() {
        let (setup, terminals, session) = with_terminal();
        setup
            .sessions
            .open_terminal(&session.id, None, SCREEN)
            .unwrap();

        setup.sessions.write_terminal(&session.id, b"ls\r").unwrap();
        setup
            .sessions
            .resize_terminal(
                &session.id,
                TerminalSize {
                    rows: 10,
                    columns: 40,
                },
            )
            .unwrap();
        terminals.print("Welcome");

        assert_eq!(terminals.written(), "ls\r");
        assert_eq!(
            terminals.sizes(),
            [TerminalSize {
                rows: 10,
                columns: 40
            }]
        );
        assert_eq!(*setup.events.terminal.lock().unwrap(), "Welcome");
    }

    #[test]
    fn taking_a_session_back_ends_the_terminal_and_reads_the_conversation_anew() {
        let (setup, terminals, session) = with_terminal();
        setup
            .sessions
            .open_terminal(&session.id, None, SCREEN)
            .unwrap();
        setup.files.add_file(
            format!("/home/me/.claude/projects/-work-tower/{}.jsonl", session.id),
            r#"{"type":"user","message":{"content":"Typed in the terminal"}}"#,
        );

        let back = setup.sessions.close_terminal(&session.id).unwrap();

        assert_eq!(back.state, SessionState::Resting);
        assert!(!terminals.running());
        let conversation = setup.sessions.conversation(&session.id).unwrap();
        assert!(
            matches!(&conversation[0], Entry::User { text, .. } if text == "Typed in the terminal")
        );
        let changes = setup.events.conversations.lock().unwrap();
        assert_eq!(changes.last().unwrap().from, 0);
    }

    #[test]
    fn a_terminal_whose_program_ends_gives_the_session_back_by_itself() {
        let (setup, terminals, session) = with_terminal();
        setup
            .sessions
            .open_terminal(&session.id, None, SCREEN)
            .unwrap();

        terminals.end();

        assert_eq!(state(&setup, &session.id), SessionState::Resting);
        assert_eq!(
            setup.sessions.close_terminal(&session.id),
            Err(SessionError::NotInTerminal)
        );
    }

    #[test]
    fn a_terminal_that_cannot_be_started_leaves_the_session_as_it_was() {
        let (setup, terminals, session) = with_terminal();
        terminals.refuse_to_start();

        let opened = setup.sessions.open_terminal(&session.id, None, SCREEN);

        assert!(matches!(
            opened,
            Err(SessionError::TerminalNotStarted { .. })
        ));
        assert_eq!(state(&setup, &session.id), SessionState::Resting);
    }

    #[test]
    fn after_the_terminal_the_next_message_starts_a_process_that_resumes() {
        let (setup, _terminals, session) = with_terminal();
        setup
            .sessions
            .open_terminal(&session.id, None, SCREEN)
            .unwrap();
        setup.sessions.close_terminal(&session.id).unwrap();

        setup.sessions.send(&session.id, "Hello").unwrap();

        assert!(setup.claude.launches()[0].resume);
    }

    const INIT: &str = r#"{"type":"system","subtype":"init","slash_commands":["compact","deploy"],"skills":["deploy"],"plugins":[]}"#;

    #[test]
    fn a_session_knows_the_commands_its_process_named() {
        let setup = setup();
        setup.files.add_file(
            "/home/me/.claude/skills/deploy/SKILL.md",
            "---\ndescription: Ships the app\n---\n",
        );
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.claude.print(INIT);

        let commands = setup.sessions.slash_commands(&session.id);
        assert_eq!(commands[0].name, "compact");
        assert_eq!(commands[1].name, "deploy");
        assert_eq!(commands[1].description.as_deref(), Some("Ships the app"));
        assert!(commands[1].skill);
    }

    #[test]
    fn a_session_whose_process_has_not_started_offers_the_commands_named_last() {
        let setup = setup();
        let first = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&first.id, "Hello").unwrap();
        setup.claude.print(INIT);

        let second = setup.sessions.start_fresh(Path::new("/work/tower"));

        assert_eq!(setup.sessions.slash_commands(&second.id)[1].name, "deploy");
    }

    #[test]
    fn stopping_a_turn_asks_claude_code_to_interrupt_and_the_user_is_next_when_it_did() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.sessions.stop_turn(&session.id).unwrap();
        let asked = setup.claude.sent().last().cloned().unwrap_or_default();
        setup.claude.print(r#"{"type":"result","subtype":"error_during_execution","is_error":true,"terminal_reason":"aborted_streaming"}"#);

        assert!(asked.contains(r#""subtype":"interrupt""#), "{asked}");
        assert_eq!(setup.sessions.list()[0].state, SessionState::YourTurn);
        assert_eq!(
            setup.sessions.conversation(&session.id).unwrap().last(),
            Some(&Entry::Notice {
                notice: Notice::TurnStopped
            })
        );
    }

    #[test]
    fn stopping_a_session_that_does_not_work_asks_nothing() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        setup.sessions.stop_turn(&session.id).unwrap();

        assert_eq!(setup.claude.sent().len(), 0);
    }

    const INIT_DEFAULT: &str = r#"{"type":"system","subtype":"init","permissionMode":"default"}"#;
    const MODE_IS_PLAN: &str =
        r#"{"type":"system","subtype":"status","status":null,"permissionMode":"plan"}"#;
    const AUTO_REFUSED: &str = r#"{"type":"control_response","response":{"subtype":"error","request_id":"tower-mode-auto","error":"auto mode unavailable for this model"}}"#;

    fn mode(setup: &Setup) -> Option<PermissionMode> {
        setup.sessions.list()[0].details.permission_mode
    }

    #[test]
    fn a_session_shows_the_permission_mode_its_process_names() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        assert_eq!(mode(&setup), None);
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.claude.print(INIT_DEFAULT);

        assert_eq!(mode(&setup), Some(PermissionMode::Default));
    }

    #[test]
    fn a_running_process_is_asked_to_change_the_mode_and_the_session_shows_it_once_it_did() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(INIT_DEFAULT);

        let asked = setup
            .sessions
            .set_permission_mode(&session.id, PermissionMode::Plan)
            .unwrap();

        assert_eq!(
            setup.claude.sent().last().unwrap(),
            &claude_stream::permission_mode_line(PermissionMode::Plan)
        );
        // Not before Claude Code says so.
        assert_eq!(asked.details.permission_mode, Some(PermissionMode::Default));

        setup.claude.print(MODE_IS_PLAN);

        assert_eq!(mode(&setup), Some(PermissionMode::Plan));
        let announced = setup.events.sessions.lock().unwrap();
        assert_eq!(
            announced.last().unwrap().details.permission_mode,
            Some(PermissionMode::Plan)
        );
    }

    #[test]
    fn without_a_process_the_mode_is_remembered_and_the_next_process_starts_in_it() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        let changed = setup
            .sessions
            .set_permission_mode(&session.id, PermissionMode::AcceptEdits)
            .unwrap();

        assert_eq!(
            changed.details.permission_mode,
            Some(PermissionMode::AcceptEdits)
        );
        assert_eq!(setup.claude.launches(), []);
        assert_eq!(setup.claude.sent().len(), 0);

        setup.sessions.send(&session.id, "Hello").unwrap();

        assert_eq!(
            setup.claude.launches()[0].permission_mode,
            Some(PermissionMode::AcceptEdits)
        );
    }

    #[test]
    fn a_process_that_starts_anew_goes_on_in_the_mode_the_session_shows() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(MODE_IS_PLAN);
        setup.claude.print(DONE);
        setup.claude.end();

        setup.sessions.send(&session.id, "Again").unwrap();

        assert_eq!(
            setup.claude.launches()[1].permission_mode,
            Some(PermissionMode::Plan)
        );
    }

    #[test]
    fn a_process_never_starts_in_a_mode_tower_does_not_offer() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup
            .claude
            .print(r#"{"type":"system","subtype":"init","permissionMode":"bypassPermissions"}"#);
        setup.claude.print(DONE);
        setup.claude.end();

        setup.sessions.send(&session.id, "Again").unwrap();

        assert_eq!(mode(&setup), Some(PermissionMode::BypassPermissions));
        assert_eq!(setup.claude.launches()[1].permission_mode, None);
    }

    #[test]
    fn a_mode_tower_does_not_offer_cannot_be_set() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        for refused in [PermissionMode::BypassPermissions, PermissionMode::DontAsk] {
            assert_eq!(
                setup.sessions.set_permission_mode(&session.id, refused),
                Err(SessionError::ModeNotOffered)
            );
        }
        assert_eq!(mode(&setup), None);
        assert_eq!(
            setup
                .sessions
                .set_permission_mode("nobody", PermissionMode::Plan),
            Err(SessionError::UnknownSession)
        );
    }

    #[test]
    fn a_session_in_a_terminal_does_not_change_its_mode() {
        let (setup, _terminals, session) = with_terminal();
        setup
            .sessions
            .open_terminal(&session.id, None, SCREEN)
            .unwrap();

        assert_eq!(
            setup
                .sessions
                .set_permission_mode(&session.id, PermissionMode::Plan),
            Err(SessionError::InTerminal)
        );
        assert_eq!(
            setup.sessions.next_permission_mode(&session.id),
            Err(SessionError::InTerminal)
        );
    }

    #[test]
    fn the_next_mode_follows_the_one_the_session_is_in() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        // Without a process each step is taken at once.
        setup.sessions.next_permission_mode(&session.id).unwrap();
        assert_eq!(mode(&setup), Some(PermissionMode::Default));
        setup.sessions.next_permission_mode(&session.id).unwrap();
        assert_eq!(mode(&setup), Some(PermissionMode::AcceptEdits));

        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.sessions.next_permission_mode(&session.id).unwrap();

        assert_eq!(
            setup.claude.sent().last().unwrap(),
            &claude_stream::permission_mode_line(PermissionMode::Plan)
        );
        assert_eq!(
            setup.sessions.next_permission_mode("nobody"),
            Err(SessionError::UnknownSession)
        );
    }

    #[test]
    fn a_refused_mode_leaves_a_notice_and_the_next_mode_skips_it_from_then_on() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(MODE_IS_PLAN);
        setup.sessions.next_permission_mode(&session.id).unwrap();
        assert_eq!(
            setup.claude.sent().last().unwrap(),
            &claude_stream::permission_mode_line(PermissionMode::Auto)
        );

        setup.claude.print(AUTO_REFUSED);

        assert_eq!(mode(&setup), Some(PermissionMode::Plan));
        assert_eq!(
            setup.sessions.conversation(&session.id).unwrap().last(),
            Some(&Entry::Notice {
                notice: Notice::ModeRefused {
                    mode: PermissionMode::Auto,
                    reason: "auto mode unavailable for this model".to_string(),
                }
            })
        );

        setup.sessions.next_permission_mode(&session.id).unwrap();

        assert_eq!(
            setup.claude.sent().last().unwrap(),
            &claude_stream::permission_mode_line(PermissionMode::Default)
        );
    }

    #[test]
    fn a_mode_the_process_changed_to_after_all_is_no_longer_skipped() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(AUTO_REFUSED);
        setup
            .claude
            .print(r#"{"type":"system","subtype":"status","status":null,"permissionMode":"auto"}"#);
        setup.claude.print(MODE_IS_PLAN);

        setup.sessions.next_permission_mode(&session.id).unwrap();

        assert_eq!(
            setup.claude.sent().last().unwrap(),
            &claude_stream::permission_mode_line(PermissionMode::Auto)
        );
    }

    #[test]
    fn a_session_shows_its_work_in_the_background_until_that_ends() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.claude.print(r#"{"type":"system","subtype":"task_started","task_id":"a1","description":"Run the tests","task_type":"local_bash","is_backgrounded":true}"#);
        setup.claude.print(r#"{"type":"system","subtype":"task_started","task_id":"a2","description":"Look around","task_type":"local_agent","is_backgrounded":false}"#);
        let running = setup.sessions.list()[0].background.clone();
        setup
            .claude
            .print(r#"{"type":"system","subtype":"task_notification","task_id":"a1"}"#);

        assert_eq!(running.len(), 1);
        assert_eq!(running[0].description, "Run the tests");
        assert_eq!(setup.sessions.list()[0].background.len(), 0);
    }

    /// A workflow as Claude Code reported it on 2026-12-17, shortened.
    const WORKFLOW_CALL: &str = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t1","name":"Workflow","input":{"script":"export const meta = { name: 'probe', phases: [{ title: 'Eins' }] }"}}]}}"#;
    const WORKFLOW_STARTED: &str = r#"{"type":"system","subtype":"task_started","task_id":"w7","tool_use_id":"t1","description":"Zwei Probe-Agenten","task_type":"local_workflow","workflow_name":"probe"}"#;
    const WORKFLOW_LAUNCHED: &str = r#"{"type":"user","message":{"content":[{"tool_use_id":"t1","type":"tool_result","content":"Workflow launched in background. Task ID: w7\nTranscript dir: /c/wf_1"}]}}"#;
    const WORKFLOW_PROGRESS: &str = r#"{"type":"system","subtype":"task_progress","task_id":"w7","tool_use_id":"t1","usage":{"total_tokens":5,"tool_uses":1,"duration_ms":9},"workflow_progress":[{"type":"workflow_phase","index":1,"title":"Eins"},{"type":"workflow_agent","index":1,"label":"erster","phaseIndex":1,"agentId":"a5ade","state":"start"}]}"#;

    fn workflow_at_first_call(setup: &Setup, session_id: &str) -> crate::workflow::Workflow {
        setup
            .sessions
            .conversation(session_id)
            .unwrap()
            .iter()
            .find_map(|entry| match entry {
                Entry::Tool { workflow, .. } => workflow.as_deref().cloned(),
                _ => None,
            })
            .expect("a workflow")
    }

    #[test]
    fn a_workflow_runs_in_the_background_and_shows_its_agents_at_its_call() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.claude.print(WORKFLOW_CALL);
        setup.claude.print(WORKFLOW_STARTED);
        setup.claude.print(WORKFLOW_LAUNCHED);
        setup.claude.print(WORKFLOW_PROGRESS);
        let background = setup.sessions.list()[0].background.clone();
        let running = workflow_at_first_call(&setup, &session.id);
        setup.claude.print(r#"{"type":"system","subtype":"task_updated","task_id":"w7","patch":{"status":"completed"}}"#);
        setup.claude.print(r#"{"type":"system","subtype":"task_notification","task_id":"w7","tool_use_id":"t1","status":"completed","workflow_progress_omitted":0}"#);

        assert_eq!(background.len(), 1);
        assert_eq!(background[0].kind, "local_workflow");
        assert_eq!(running.task_id.as_deref(), Some("w7"));
        assert_eq!(running.agents[0].label, "erster");
        assert_eq!(running.agents[0].state, AgentState::Running);
        assert_eq!(setup.sessions.list()[0].background.len(), 0);
        let ended = workflow_at_first_call(&setup, &session.id);
        assert_eq!(ended.status, WorkflowStatus::Completed);
        assert_eq!(ended.agents[0].state, AgentState::Done);
    }

    #[test]
    fn a_workflow_claude_code_no_longer_knows_counts_as_stopped_when_taken_off() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(WORKFLOW_CALL);
        setup.claude.print(WORKFLOW_STARTED);

        setup.sessions.forget_task(&session.id, "w7").unwrap();

        assert_eq!(
            workflow_at_first_call(&setup, &session.id).status,
            WorkflowStatus::Stopped
        );
    }

    #[test]
    fn the_steps_of_an_agent_of_a_workflow_are_read_from_its_transcript() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(WORKFLOW_CALL);
        setup.claude.print(WORKFLOW_LAUNCHED);
        setup.claude.print(WORKFLOW_PROGRESS);
        setup.files.add_file(
            "/c/wf_1/agent-a5ade.jsonl",
            r#"{"isSidechain":true,"type":"assistant","message":{"content":[{"type":"tool_use","id":"s1","name":"Bash","input":{"command":"echo zwei"}}]}}"#,
        );

        let steps = setup
            .sessions
            .workflow_steps(setup.files.as_ref(), &session.id, "t1", "a5ade")
            .expect("the agent is known");

        assert_eq!(steps.len(), 1);
        assert_eq!(steps[0].summary, "echo zwei");
        assert_eq!(steps[0].outcome, ToolOutcome::Running);
        assert_eq!(
            setup
                .sessions
                .workflow_steps(setup.files.as_ref(), &session.id, "t1", "unknown"),
            None
        );
    }

    const AGENT_CALL: &str = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t1","name":"Agent","input":{"description":"Look around"}}]}}"#;
    const AGENT_STARTED: &str = r#"{"type":"system","subtype":"task_started","task_id":"a2","tool_use_id":"t1","description":"Look around","task_type":"local_agent","is_backgrounded":true}"#;

    fn task_at_first_call(setup: &Setup, session_id: &str) -> Option<String> {
        setup
            .sessions
            .conversation(session_id)
            .unwrap()
            .iter()
            .find_map(|entry| match entry {
                Entry::Tool { task, .. } => Some(task.clone()),
                _ => None,
            })
            .expect("a tool call")
    }

    #[test]
    fn stopping_one_piece_of_work_asks_claude_code_for_it_and_leaves_the_turn() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(AGENT_CALL);
        setup.claude.print(AGENT_STARTED);
        let named = task_at_first_call(&setup, &session.id);

        setup.sessions.stop_task(&session.id, "a2").unwrap();
        let asked = setup.claude.sent().last().cloned().unwrap_or_default();
        // The work is shown until Claude Code says it ended (seen 2026-12-06).
        let shown_until_then = setup.sessions.list()[0].background.len();
        setup.claude.print(r#"{"type":"control_response","response":{"subtype":"success","request_id":"tower-stop-task","response":{}}}"#);
        setup.claude.print(r#"{"type":"system","subtype":"task_updated","task_id":"a2","patch":{"status":"killed"}}"#);
        setup.claude.print(r#"{"type":"system","subtype":"task_notification","task_id":"a2","tool_use_id":"t1","status":"stopped"}"#);

        assert_eq!(named, Some("a2".to_string()));
        assert!(asked.contains(r#""subtype":"stop_task""#), "{asked}");
        assert!(asked.contains(r#""task_id":"a2""#), "{asked}");
        assert_eq!(shown_until_then, 1);
        assert_eq!(setup.sessions.list()[0].background.len(), 0);
        assert_eq!(task_at_first_call(&setup, &session.id), None);
        assert_eq!(setup.sessions.list()[0].state, SessionState::Working);
    }

    #[test]
    fn work_claude_code_no_longer_knows_can_be_taken_off_without_asking() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(AGENT_CALL);
        setup.claude.print(AGENT_STARTED);
        let sent_before = setup.claude.sent().len();

        setup.sessions.forget_task(&session.id, "a2").unwrap();

        assert_eq!(setup.claude.sent().len(), sent_before);
        assert_eq!(setup.sessions.list()[0].background.len(), 0);
        assert_eq!(task_at_first_call(&setup, &session.id), None);
        assert_eq!(setup.sessions.list()[0].state, SessionState::Working);
        assert_eq!(setup.sessions.forget_task(&session.id, "a2"), Ok(()));
        assert_eq!(
            setup.sessions.forget_task("no-such-session", "a2"),
            Err(SessionError::UnknownSession)
        );
    }

    #[test]
    fn stopping_work_the_session_does_not_have_asks_nothing() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        let sent_before = setup.claude.sent().len();

        setup.sessions.stop_task(&session.id, "a9").unwrap();

        assert_eq!(setup.claude.sent().len(), sent_before);
        assert_eq!(
            setup.sessions.stop_task("no-such-session", "a9"),
            Err(SessionError::UnknownSession)
        );
    }

    #[test]
    fn a_process_that_ends_takes_its_subagents_with_it() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(AGENT_CALL);
        setup.claude.print(AGENT_STARTED);

        setup.claude.end();

        assert_eq!(task_at_first_call(&setup, &session.id), None);
        assert_eq!(setup.sessions.list()[0].background.len(), 0);
    }

    #[test]
    fn a_turn_claude_code_begins_itself_shows_the_session_at_work() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(r#"{"type":"system","subtype":"task_started","task_id":"a1","description":"Run the tests","task_type":"local_bash","is_backgrounded":true}"#);
        setup
            .claude
            .print(r#"{"type":"result","subtype":"success","is_error":false}"#);
        let after_the_turn = state(&setup, &session.id);

        // The work in the background ended, and Claude Code goes on by itself.
        setup.claude.print(r#"{"type":"system","subtype":"task_notification","task_id":"a1","status":"completed"}"#);
        setup.claude.print(
            r#"{"type":"system","subtype":"init","slash_commands":["compact"],"skills":[]}"#,
        );
        let in_its_own_turn = state(&setup, &session.id);
        setup
            .claude
            .print(r#"{"type":"result","subtype":"success","is_error":false}"#);

        assert_eq!(after_the_turn, SessionState::YourTurn);
        assert_eq!(in_its_own_turn, SessionState::Working);
        assert_eq!(state(&setup, &session.id), SessionState::YourTurn);
    }

    const ONE_ANSWERED: &str = r#"{"type":"result","subtype":"success","is_error":false}"#;
    const RESET: &str = r#"{"type":"conversation_reset","new_conversation_id":"c9","trigger":"clear","session_id":"id-1"}"#;
    const NEW_INIT: &str = r#"{"type":"system","subtype":"init","session_id":"new-1","model":"claude-haiku-5-5","permissionMode":"plan","slash_commands":[],"skills":[]}"#;
    const CLEARED: &str = r#"{"type":"result","subtype":"success","is_error":false,"num_turns":0,"total_cost_usd":0,"session_id":"new-1"}"#;

    /// A session that had one turn and then got `/clear`, as Claude Code answers it.
    fn cleared(setup: &Setup) -> Session {
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(r#"{"type":"system","subtype":"init","session_id":"id-1","slash_commands":[],"skills":[]}"#);
        setup
            .claude
            .print(r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Hi."}]}}"#);
        setup.claude.print(
            r#"{"type":"result","subtype":"success","is_error":false,"total_cost_usd":0.5}"#,
        );
        setup.sessions.send(&session.id, "/clear").unwrap();
        setup.claude.print(RESET);
        setup.claude.print(NEW_INIT);
        setup.claude.print(CLEARED);
        session
    }

    #[test]
    fn clear_goes_on_with_the_new_conversation_in_the_same_place() {
        let setup = setup();
        let other = setup.sessions.start_fresh(Path::new("/work/shop"));
        let session = cleared(&setup);
        let listed = setup.sessions.list();

        let ids: Vec<_> = listed.iter().map(|one| one.id.as_str()).collect();
        assert_eq!(ids, [other.id.as_str(), "new-1"]);
        let renewed = setup.events.renewed.lock().unwrap().clone();
        assert_eq!(renewed.len(), 1);
        assert_eq!(renewed[0].0, session.id);
        assert_eq!(renewed[0].1.id, "new-1");
        assert_eq!(listed[1].state, SessionState::YourTurn);
        assert_eq!(listed[1].title, None);
        assert_eq!(setup.sessions.conversation("new-1"), Some(Vec::new()));
        assert_eq!(setup.sessions.conversation(&session.id), None);
    }

    #[test]
    fn clear_keeps_the_process_and_starts_cost_and_context_from_zero() {
        let setup = setup();
        let _ = cleared(&setup);
        let details = setup.sessions.list()[0].details.clone();

        setup.sessions.send("new-1", "Next").unwrap();
        setup.claude.print(
            r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Fine."}]}}"#,
        );

        assert_eq!(setup.claude.launches().len(), 1);
        assert_eq!(details.cost_milli_usd, Some(0));
        assert_eq!(details.context_tokens, None);
        assert_eq!(details.model.as_deref(), Some("claude-haiku-5-5"));
        assert_eq!(
            setup.sessions.conversation("new-1").unwrap().len(),
            2,
            "the new conversation takes the answer of the old process"
        );
    }

    #[test]
    fn clear_without_a_new_id_changes_nothing() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();

        setup.claude.print(r#"{"type":"system","subtype":"init","session_id":"id-1","slash_commands":[],"skills":[]}"#);
        setup.claude.print(ONE_ANSWERED);

        assert_eq!(setup.sessions.list()[0].id, session.id);
        assert!(setup.events.renewed.lock().unwrap().is_empty());
    }

    #[test]
    fn work_that_is_sent_to_the_background_later_shows_from_then_on() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hello").unwrap();
        setup.claude.print(r#"{"type":"system","subtype":"task_started","task_id":"a2","description":"Look around","task_type":"local_agent","is_backgrounded":false}"#);

        setup.claude.print(r#"{"type":"system","subtype":"task_updated","task_id":"a2","patch":{"is_backgrounded":true}}"#);

        assert_eq!(setup.sessions.list()[0].background[0].id, "a2");
    }

    #[test]
    fn a_session_starts_with_the_model_the_user_chose() {
        let setup = setup();
        let session =
            setup
                .sessions
                .start_fresh_on(MAIN_ACCOUNT, Path::new("/work/tower"), Some("opus"));

        setup.sessions.send(&session.id, "Hello").unwrap();

        assert_eq!(setup.claude.launches()[0].model.as_deref(), Some("opus"));
    }

    #[test]
    fn a_fresh_session_shows_the_chosen_model_before_it_answers_also_after_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = started_with(&files, &claude);

        let session = before.start_fresh_on(MAIN_ACCOUNT, Path::new("/work/tower"), Some("opus"));

        assert_eq!(session.details.model.as_deref(), Some("opus"));
        drop(before);
        let after = started_with(&files, &claude);
        assert_eq!(after.list()[0].details.model.as_deref(), Some("opus"));
    }

    #[test]
    fn after_a_restart_a_session_goes_on_with_the_model_it_had() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = started_with(&files, &claude);
        let session = before.start_fresh_on(MAIN_ACCOUNT, Path::new("/work/tower"), Some("opus"));
        before.send(&session.id, "Hi").unwrap();
        // Since then the session was switched to another model.
        files.add_file(
            format!("/home/me/.claude/projects/-work-tower/{}.jsonl", session.id),
            ANSWER_WITH_USAGE,
        );
        drop(before);

        let after = started_with(&files, &claude);
        after.send(&session.id, "Weiter").unwrap();

        let launches = claude.launches();
        assert_eq!(launches.len(), 2);
        assert_eq!(launches[1].model.as_deref(), Some("claude-fable-5-2"));
    }

    #[test]
    fn a_session_knows_its_model_again_after_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = started_with(&files, &claude);
        let session = before.start_fresh(Path::new("/work/tower"));
        before.send(&session.id, "Hi").unwrap();
        files.add_file(
            format!("/home/me/.claude/projects/-work-tower/{}.jsonl", session.id),
            ANSWER_WITH_USAGE,
        );

        let after = started_with(&files, &claude);

        let details = &after.list()[0].details;
        assert_eq!(details.model.as_deref(), Some("claude-fable-5-2"));
        assert_eq!(details.context_tokens, Some(42_000));
    }

    #[test]
    fn after_clear_a_restart_goes_on_with_the_new_conversation() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = started_with(&files, &claude);
        let session = before.start_fresh(Path::new("/work/tower"));
        before.send(&session.id, "/clear").unwrap();
        claude.print(RESET);
        claude.print(NEW_INIT);
        claude.print(CLEARED);

        let after = started_with(&files, &claude);
        after.send("new-1", "Hello again").unwrap();

        assert_eq!(after.list()[0].id, "new-1");
        let launch = claude.launches().last().cloned().unwrap();
        assert_eq!(launch.session_id, "new-1");
        assert!(launch.resume);
    }

    #[test]
    fn the_commands_are_known_again_after_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = started_with(&files, &claude);
        let session = before.start_fresh(Path::new("/work/tower"));
        before.send(&session.id, "Hi").unwrap();
        claude.print(INIT);

        let after = started_with(&files, &claude);

        assert_eq!(after.slash_commands(&session.id)[1].name, "deploy");
    }

    #[test]
    fn nothing_is_known_about_the_usage_before_claude_code_says_so() {
        let setup = setup();

        assert_eq!(setup.sessions.usage(0), []);
    }

    #[test]
    fn takes_the_usage_claude_code_reports_and_says_so() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hi").unwrap();

        setup.claude.print(USAGE);

        let usage = setup.sessions.usage(0);
        assert_eq!(usage.len(), 1);
        assert_eq!(usage[0].account, "main");
        assert_eq!(usage[0].five_hour.map(|limit| limit.used_percent), Some(30));
        assert_eq!(usage[0].seven_day.map(|limit| limit.used_percent), Some(5));
        assert_eq!(setup.events.usage.lock().unwrap().as_slice(), usage);
    }

    #[test]
    fn a_limit_whose_window_is_over_is_left_out() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.send(&session.id, "Hi").unwrap();
        setup.claude.print(USAGE);

        let usage = setup.sessions.usage(1000);

        assert_eq!(usage[0].five_hour, None);
        assert_eq!(usage[0].seven_day.map(|limit| limit.used_percent), Some(5));
        assert_eq!(setup.sessions.usage(9000), []);
    }

    #[test]
    fn the_usage_is_known_again_after_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = started_with(&files, &claude);
        let session = before.start_fresh(Path::new("/work/tower"));
        before.send(&session.id, "Hi").unwrap();
        claude.print(USAGE);

        let after = started_with(&files, &claude);

        assert_eq!(after.usage(0), before.usage(0));
        assert_eq!(after.usage(0).len(), 1);
    }

    #[test]
    fn sessions_are_back_after_a_restart_resting_and_in_their_order() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = started_with(&files, &claude);
        let first = before.start_fresh(Path::new("/work/tower"));
        let second = before.start_fresh(Path::new("/work/other"));
        before.send(&first.id, "Hello").unwrap();
        drop(before);

        let after = started_with(&files, &claude);

        let sessions = after.list();
        assert_eq!(sessions.len(), 2);
        assert_eq!(sessions[0].id, first.id);
        assert_eq!(sessions[0].title.as_deref(), Some("Hello"));
        assert_eq!(sessions[0].state, SessionState::Resting);
        assert_eq!(sessions[1].id, second.id);
        assert_eq!(sessions[1].project_path, "/work/other");
    }

    #[test]
    fn a_pinned_session_stands_before_the_others_of_its_project() {
        let setup = setup();
        let first = setup.sessions.start_fresh(Path::new("/work/tower"));
        let other = setup.sessions.start_fresh(Path::new("/work/other"));
        let second = setup.sessions.start_fresh(Path::new("/work/tower"));
        let third = setup.sessions.start_fresh(Path::new("/work/tower"));

        let pinned = setup.sessions.set_pinned(&third.id, true).unwrap();
        setup.sessions.set_pinned(&second.id, true).unwrap();

        assert!(pinned.pinned);
        let of_tower: Vec<String> = setup
            .sessions
            .list()
            .into_iter()
            .filter(|session| session.project_path == "/work/tower")
            .map(|session| session.id)
            .collect();
        // The pinned ones keep their order among themselves, and so do the others.
        assert_eq!(of_tower, [second.id, third.id, first.id]);
        assert_eq!(setup.sessions.list().len(), 4);
        assert!(setup.sessions.list().iter().any(|s| s.id == other.id));
    }

    #[test]
    fn a_session_that_is_not_pinned_any_more_stands_where_it_was_opened() {
        let setup = setup();
        let first = setup.sessions.start_fresh(Path::new("/work/tower"));
        let second = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.set_pinned(&second.id, true).unwrap();

        let unpinned = setup.sessions.set_pinned(&second.id, false).unwrap();

        assert!(!unpinned.pinned);
        let ids: Vec<String> = setup.sessions.list().into_iter().map(|s| s.id).collect();
        assert_eq!(ids, [first.id, second.id]);
    }

    #[test]
    fn a_session_says_that_it_was_pinned_or_muted() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        setup.sessions.set_pinned(&session.id, true).unwrap();
        assert!(setup.events.sessions.lock().unwrap().last().unwrap().pinned);

        let muted = setup.sessions.set_muted(&session.id, true).unwrap();
        assert!(muted.muted);
        assert!(setup.events.sessions.lock().unwrap().last().unwrap().muted);
    }

    #[test]
    fn a_muted_session_goes_on_working_and_stays_muted() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));
        setup.sessions.set_muted(&session.id, true).unwrap();

        setup.sessions.send(&session.id, "Hello").unwrap();
        assert_eq!(state(&setup, &session.id), SessionState::Working);
        setup.claude.print(DONE);

        let listed = &setup.sessions.list()[0];
        assert_eq!(listed.state, SessionState::YourTurn);
        assert!(listed.muted);

        let loud = setup.sessions.set_muted(&session.id, false).unwrap();
        assert!(!loud.muted);
    }

    #[test]
    fn a_session_tower_does_not_have_cannot_be_pinned_or_muted() {
        let setup = setup();

        assert_eq!(
            setup.sessions.set_pinned("nobody", true),
            Err(SessionError::UnknownSession)
        );
        assert_eq!(
            setup.sessions.set_muted("nobody", true),
            Err(SessionError::UnknownSession)
        );
    }

    #[test]
    fn sessions_are_still_pinned_and_muted_after_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = started_with(&files, &claude);
        let first = before.start_fresh(Path::new("/work/tower"));
        let second = before.start_fresh(Path::new("/work/tower"));
        before.set_muted(&first.id, true).unwrap();
        before.set_pinned(&second.id, true).unwrap();
        drop(before);

        let after = started_with(&files, &claude);

        let sessions = after.list();
        assert_eq!(sessions[0].id, second.id);
        assert!(sessions[0].pinned);
        assert!(!sessions[0].muted);
        assert_eq!(sessions[1].id, first.id);
        assert!(sessions[1].muted);
        assert!(!sessions[1].pinned);
    }

    #[test]
    fn a_restored_session_shows_its_conversation_and_goes_on_from_its_transcript() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = started_with(&files, &claude);
        let session = before.start_fresh(Path::new("/work/tower"));
        before.send(&session.id, "Hello").unwrap();
        drop(before);
        files.add_file(
            format!("/home/me/.claude/projects/-work-tower/{}.jsonl", session.id),
            &format!(
                "{}\n{TEXT}\n",
                r#"{"type":"user","message":{"role":"user","content":"Hello"}}"#
            ),
        );

        let after = started_with(&files, &claude);
        let conversation = after.conversation(&session.id).unwrap();
        after.send(&session.id, "More").unwrap();

        assert_eq!(conversation.len(), 2);
        assert_eq!(
            conversation[0],
            // The example transcript's lines say no time.
            Entry::User {
                text: "Hello".to_string(),
                sent_seconds: None,
                pastes: Vec::new(),
                images: Vec::new(),
            }
        );
        assert_eq!(after.conversation(&session.id).unwrap().len(), 3);
        assert!(claude.launches().last().unwrap().resume);
    }

    #[test]
    fn a_restored_session_that_was_never_written_to_begins() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let session = started_with(&files, &claude).start_fresh(Path::new("/work/tower"));

        let after = started_with(&files, &claude);
        after.send(&session.id, "Hello").unwrap();

        assert!(!claude.launches().last().unwrap().resume);
    }

    #[test]
    fn a_closed_session_is_not_back_after_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = started_with(&files, &claude);
        let session = before.start_fresh(Path::new("/work/tower"));
        before.close(&session.id, false).unwrap();

        assert_eq!(started_with(&files, &claude).list().len(), 0);
    }

    #[test]
    fn a_broken_store_means_no_sessions() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(STORE, "not [ toml");

        assert_eq!(
            started_with(&files, &Arc::new(FakeClaude::new()))
                .list()
                .len(),
            0
        );
    }

    #[test]
    fn rejects_a_blank_message_and_an_unknown_session() {
        let setup = setup();
        let session = setup.sessions.start_fresh(Path::new("/work/tower"));

        assert_eq!(
            setup.sessions.send(&session.id, "  \n"),
            Err(SessionError::EmptyMessage)
        );
        assert_eq!(
            setup.sessions.send("nothing", "Hello"),
            Err(SessionError::UnknownSession)
        );
        assert_eq!(setup.sessions.conversation("nothing"), None);
    }

    #[test]
    fn knows_which_projects_have_sessions() {
        let setup = setup();
        setup.sessions.start_fresh(Path::new("/work/tower"));

        assert!(setup.sessions.has_session_in(Path::new("/work/tower")));
        assert!(!setup.sessions.has_session_in(Path::new("/work/other")));
        assert_eq!(setup.sessions.ids(), HashSet::from(["id-1".to_string()]));
    }
}
