//! The core's front door: built once at start, then asked by the bridge.

use std::fmt;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use crate::accounts::Accounts;
use crate::api::AppShell;
use crate::audio_hint::AUDIO_HINT;
use crate::browser::LinkOpener;
use crate::claude_process::ClaudeLauncher;
use crate::composer::Outgoing;
use crate::conversation::Entry;
use crate::dictation::Dictation;
use crate::drawing_hint::drawing_hint;
use crate::editing::Editing;
use crate::environment::Environment;
use crate::favorites::KeptFavorites;
use crate::file_system::FileSystem;
use crate::file_view::{self, FileView};
use crate::folder_watch::{FolderWatch, NoFolderWatch};
use crate::game::KeptGame;
use crate::git_remote::RunningChanges;
use crate::git_stash::{self, GitRunner, Stash, StashContent};
use crate::hook_sources::HookSources;
use crate::i18n::{CatalogError, Locale, Texts, locale_from_environment};
use crate::language_servers::LanguageServers;
use crate::memory;
use crate::programs::Programs;
use crate::project::{Project, ProjectError, Projects};
use crate::project_files::RunningSearch;
use crate::resume::{ResumableSession, ResumableSessions, TimelineEntry, ToolCall, claude_folder};
use crate::running_sessions::RunningSessions;
use crate::session::{
    NewSessionId, Now, Session, SessionError, SessionEvents, SessionStore, Sessions,
};
use crate::session_details::PermissionMode;
use crate::slash_commands::SlashCommand;
use crate::stash_origin;
use crate::storage_location::{config_folder, data_folder};
use crate::templates::KeptTemplates;
use crate::terminal::{TerminalLauncher, TerminalSize};
use crate::theme::{Theme, ThemeError, default_theme};
use crate::tool_picture::ToolPicture;
use crate::tower_commands::{self, CommandOutcome, Effect, TowerCommand};
use crate::usage::AccountUsage;
use crate::wall_clock::{NoWallClock, WallClock};
use crate::window_size::{KeptWindowSize, WindowSize};
use crate::worktree::WorktreeReader;

mod accounts;
mod composer;
mod context;
mod diagrams;
mod dictation;
mod editing;
mod favorites;
mod files;
mod forges;
mod game;
mod git_log;
mod language_servers;
mod links;
mod merge_request_approve;
mod merge_request_comments;
mod merge_request_worktree;
mod merge_requests;
mod pdf;
mod project_files;
use project_files::SearchedStatus;
mod renaming;
mod search;
mod sources;
mod usage;

/// Tower without a window. The bridge owns one and passes every command on to it.
pub struct Core {
    /// For questions to Claude Code outside of any session.
    claude: Arc<dyn ClaudeLauncher>,
    /// Tower's own folder.
    data_folder: PathBuf,
    /// Where Tower keeps worktrees of merge requests (spec 0027, W1).
    review_worktrees: PathBuf,
    wall_clock: Arc<dyn WallClock>,
    version: String,
    development: bool,
    locale: Locale,
    texts: Texts,
    theme: Theme,
    projects: Mutex<Projects>,
    accounts: Arc<Accounts>,
    resumable: Arc<ResumableSessions>,
    sessions: Sessions,
    git: Arc<dyn GitRunner>,
    /// What fetches, pulls or pushes right now.
    git_changes: RunningChanges,
    links: LinkOpener,
    /// The search through a project that runs right now.
    project_search: RunningSearch,
    /// What Git said last about the folder of a search.
    searched_status: SearchedStatus,
    file_system: Arc<dyn FileSystem>,
    /// The config folder of Claude Code's main account.
    claude_folder: PathBuf,
    /// The user's home folder, for `~` in command lines.
    home: Option<PathBuf>,
    /// The folders for temporary files.
    temporary: Vec<PathBuf>,
    window_size: KeptWindowSize,
    templates: KeptTemplates,
    favorites: KeptFavorites,
    game: KeptGame,
    now: Now,
    /// Not there where nothing can be recorded, e.g. in tests.
    dictation: Option<Dictation>,
    /// Not there where nothing may reach GitLab or GitHub, e.g. in tests.
    forges: Option<forges::Forges>,
    /// Watches the folders of the tree of files that is shown (spec 0043).
    folder_watch: Arc<dyn FolderWatch>,
    /// The files in the editor (spec 0044). Not there where none can be edited.
    editing: Option<Editing>,
    renames: renaming::Renames,
    /// Watches the folders of the files in the editor.
    edit_watch: Arc<dyn FolderWatch>,
    /// The language servers the user can switch on (spec 0035).
    language_servers: LanguageServers,
    /// Where the tools in the hooks come from and what their newest versions are (spec 0046).
    hook_sources: HookSources,
}

/// Everything outside of Tower the core reaches for. The bridge hands in the real things,
/// tests hand in stand-ins.
pub struct Outside {
    pub file_system: Arc<dyn FileSystem>,
    pub running_sessions: Arc<dyn RunningSessions>,
    pub claude: Arc<dyn ClaudeLauncher>,
    pub git: Arc<dyn GitRunner>,
    /// The programs of the desktop, like the browser.
    pub programs: Arc<dyn Programs>,
    pub terminals: Arc<dyn TerminalLauncher>,
    /// Is told what changes while sessions run.
    pub session_events: Arc<dyn SessionEvents>,
    pub new_session_id: NewSessionId,
    pub now: Now,
}

impl Core {
    /// Starts the core: finds the user's language, loads its texts and the theme, and reads
    /// the projects from Tower's own folder.
    ///
    /// # Errors
    ///
    /// Fails if a catalog or theme that ships with Tower is broken, if the environment does
    /// not say where Tower's and Claude Code's folders are, or if the projects cannot be read.
    pub fn start(
        environment: &dyn Environment,
        outside: Outside,
        version: &str,
    ) -> Result<Core, StartError> {
        let locale = locale_from_environment(environment);
        let texts = Texts::embedded(locale).map_err(StartError::Catalog)?;
        let theme = default_theme().map_err(StartError::Theme)?;

        let folder = config_folder(environment).ok_or(StartError::NoConfigFolder)?;
        let Outside {
            file_system,
            running_sessions,
            claude,
            git,
            programs,
            terminals,
            session_events,
            new_session_id,
            now,
        } = outside;
        let projects = Projects::load(file_system.clone(), folder.join(PROJECTS_FILE))
            .map_err(StartError::Projects)?;

        let claude_folder = claude_folder(environment).ok_or(StartError::NoConfigFolder)?;
        let store = SessionStore {
            file_system: file_system.clone(),
            file: folder.join(SESSIONS_FILE),
            usage_file: folder.join(USAGE_FILE),
            commands_file: folder.join(SLASH_COMMANDS_FILE),
        };
        let accounts = Arc::new(Accounts::load(
            file_system.clone(),
            folder.join(ACCOUNTS_FILE),
            claude_folder.clone(),
        ));
        let resumable = Arc::new(
            ResumableSessions::new(file_system.clone(), running_sessions, claude_folder.clone())
                .with_accounts(accounts.clone())
                .with_names(folder.join(SESSION_NAMES_FILE)),
        );
        let sessions = Sessions::restored(
            claude.clone(),
            session_events,
            resumable.clone(),
            new_session_id,
            now.clone(),
            store,
        )
        .with_terminals(terminals)
        .with_worktree_reader(WorktreeReader::new(git.clone(), file_system.clone()))
        .with_added_prompt(format!("{}\n\n{AUDIO_HINT}", drawing_hint(&theme.colors)));

        let window_size = KeptWindowSize::load(file_system.as_ref(), &folder.join(WINDOW_FILE));
        let templates = KeptTemplates::load(file_system.clone(), &folder.join(TEMPLATES_FILE));
        let home = environment.variable("HOME").map(PathBuf::from);
        let temporary = sources::temporary_folders(environment);
        let links = LinkOpener::load(
            file_system.clone(),
            programs,
            home.clone(),
            folder.join(LINKS_FILE),
        );
        let favorites = KeptFavorites::load(file_system.clone(), &folder.join(FAVORITES_FILE));
        let game = KeptGame::new(file_system.clone(), &folder.join(GAME_FILE));
        let hook_sources = HookSources::in_folder(file_system.clone(), home.clone(), &folder);

        let data = data_folder(environment).unwrap_or_else(|| folder.clone());
        let language_servers = LanguageServers::new(
            data.join("language-servers"),
            folder.join(LANGUAGE_SERVERS_FILE),
        );

        Ok(Core {
            claude,
            language_servers,
            hook_sources,
            review_worktrees: data.join("worktrees"),
            data_folder: folder.clone(),
            wall_clock: Arc::new(NoWallClock),
            window_size,
            templates,
            favorites,
            game,
            now,
            version: version.to_string(),
            development: false,
            locale,
            texts,
            theme,
            projects: Mutex::new(projects),
            accounts,
            resumable,
            sessions,
            git,
            git_changes: RunningChanges::default(),
            links,
            project_search: RunningSearch::default(),
            searched_status: SearchedStatus::default(),
            file_system,
            claude_folder,
            home,
            temporary,
            dictation: None,
            forges: None,
            folder_watch: Arc::new(NoFolderWatch),
            editing: None,
            renames: renaming::Renames::default(),
            edit_watch: Arc::new(NoFolderWatch),
        })
    }

    /// Says that this Tower was built for working on Tower itself. The UI shows that at its
    /// name, so it is not taken for the installed one.
    #[must_use]
    pub fn in_development(mut self) -> Self {
        self.development = true;
        self
    }

    /// Whether there is a newer Tower than this one. `None` if that cannot be found out.
    /// Asks GitHub, so it takes a moment.
    pub fn update_state(&self) -> Option<crate::update_check::UpdateState> {
        crate::update_check::check(&self.version)
    }

    /// Whether the plugins of Claude Code are up to date (spec 0020). `None` if none are
    /// installed. Lets Claude Code refresh its catalogs first, so it takes a while.
    pub fn plugin_updates(&self) -> Option<crate::plugin_updates::PluginCheck> {
        crate::plugin_updates::check(self.file_system.as_ref(), &self.claude_folder)
    }

    /// The tools in the hooks of Claude Code, each with its version (spec 0046). Asks every
    /// tool for its version, so it takes a moment.
    pub fn hook_tools(&self) -> Vec<crate::hook_tools::HookTool> {
        crate::hook_tools::read(
            self.file_system.as_ref(),
            &self.claude_folder,
            self.home.as_deref(),
            &self.hook_sources,
        )
    }

    /// Keeps the repository at GitHub a tool of the hooks comes from (spec 0046, H10). An
    /// empty text forgets it.
    ///
    /// # Errors
    ///
    /// Fails if the text names no repository or the file cannot be written.
    pub fn set_hook_tool_repository(
        &self,
        tool: &str,
        repository: &str,
    ) -> Result<(), crate::hook_sources::HookSourceError> {
        self.hook_sources.set_repository(tool, repository)
    }

    /// Whether there is a newer Claude Code than the installed one (spec 0041). `None` if
    /// that cannot be found out. Asks Claude Code and the npm registry, so it takes a moment.
    pub fn claude_update_state(&self) -> Option<crate::claude_update::ClaudeUpdateState> {
        crate::claude_update::check()
    }

    /// Lets Claude Code update itself (spec 0041, C5 to C7). Takes as long as the update.
    pub fn update_claude_code(&self) -> crate::claude_update::ClaudeUpdateOutcome {
        crate::claude_update::update()
    }

    /// What the UI needs before it can draw anything.
    pub fn app_shell(&self) -> AppShell {
        AppShell {
            version: self.version.clone(),
            development: self.development,
            locale: self.locale,
            texts: self.texts.clone(),
            theme: self.theme.clone(),
            permission_modes: PermissionMode::OFFERED.to_vec(),
        }
    }

    /// All projects, in the order they were added.
    pub fn projects(&self) -> Vec<Project> {
        self.lock_projects().list()
    }

    /// Makes the folder a project. If it already is one, that project is returned.
    ///
    /// # Errors
    ///
    /// Fails if the path is not an existing folder or the projects cannot be stored.
    pub fn add_project(&self, folder: &Path) -> Result<Project, ProjectError> {
        self.lock_projects().add(folder)
    }

    /// Puts the project at `position` in the list of projects (spec 0017, Z4).
    ///
    /// # Errors
    ///
    /// Fails if the projects cannot be stored.
    pub fn move_project(&self, folder: &Path, position: usize) -> Result<(), ProjectError> {
        self.lock_projects().move_to(folder, position)
    }

    /// Takes the project out of Tower. The folder itself is not touched.
    ///
    /// # Errors
    ///
    /// Fails if the project still has sessions or the projects cannot be stored.
    pub fn remove_project(&self, folder: &Path) -> Result<(), ProjectError> {
        if self.sessions.has_session_in(folder) {
            return Err(ProjectError::HasSessions);
        }

        self.lock_projects().remove(folder)
    }

    /// The earlier sessions of the project folder that can be taken up again, the most
    /// recent first.
    pub fn resumable_sessions(&self, project: &Path) -> Vec<ResumableSession> {
        self.resumable.list(project, &self.sessions.ids())
    }

    /// All sessions: the pinned ones first, then the others, each in the order they were
    /// opened.
    pub fn sessions(&self) -> Vec<Session> {
        self.sessions.list()
    }

    /// Opens a session that begins empty in the project folder.
    pub fn start_fresh_session(&self, project: &Path) -> Session {
        self.sessions.start_fresh(project)
    }

    /// Opens an earlier session of the project folder with its conversation so far.
    pub fn resume_session(&self, project: &Path, session_id: &str, title: &str) -> Session {
        self.sessions.resume(project, session_id, title)
    }

    /// Gives the session a name of the user's; a blank one brings Claude Code's title back.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session.
    pub fn rename_session(&self, session_id: &str, name: &str) -> Result<Session, SessionError> {
        self.sessions.rename(session_id, name)
    }

    /// Pins the session, so it stands before the other sessions of its project, or takes
    /// the pin away.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session.
    pub fn pin_session(&self, session_id: &str, pinned: bool) -> Result<Session, SessionError> {
        self.sessions.set_pinned(session_id, pinned)
    }

    /// Mutes the session, so it does not ask for attention, or lets it ask again.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session.
    pub fn mute_session(&self, session_id: &str, muted: bool) -> Result<Session, SessionError> {
        self.sessions.set_muted(session_id, muted)
    }

    /// Hands the session to a real terminal, where Claude Code runs `command` first if
    /// there is one.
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
        self.sessions.open_terminal(session_id, command, size)
    }

    /// Hands the terminal of the session what the user typed.
    ///
    /// # Errors
    ///
    /// Fails if the session is not in a terminal or the terminal takes no input.
    pub fn write_terminal(&self, session_id: &str, input: &[u8]) -> Result<(), SessionError> {
        self.sessions.write_terminal(session_id, input)
    }

    /// Tells the terminal of the session the new size of its screen.
    ///
    /// # Errors
    ///
    /// Fails if the session is not in a terminal.
    pub fn resize_terminal(
        &self,
        session_id: &str,
        size: TerminalSize,
    ) -> Result<(), SessionError> {
        self.sessions.resize_terminal(session_id, size)
    }

    /// Changes how much the session does without asking. Without a running process the
    /// mode is remembered for the next one.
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
        self.sessions.set_permission_mode(session_id, mode)
    }

    /// Changes the session to the permission mode that follows its own.
    ///
    /// # Errors
    ///
    /// Fails like [`Core::set_permission_mode`].
    pub fn next_permission_mode(&self, session_id: &str) -> Result<Session, SessionError> {
        self.sessions.next_permission_mode(session_id)
    }

    /// Stops the turn a session is working on, with its subagents.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session or Claude Code does not take the request.
    pub fn stop_turn(&self, session_id: &str) -> Result<(), SessionError> {
        self.sessions.stop_turn(session_id)
    }

    /// Takes back a message that waits for the end of the turn, if it still waits.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session.
    pub fn withdraw_queued(
        &self,
        session_id: &str,
        index: usize,
        shown: &str,
    ) -> Result<(), SessionError> {
        self.sessions.withdraw_queued(session_id, index, shown)
    }

    /// Puts a message that waits for the end of the turn to another place in the line, if it
    /// still waits. `to` counts in the line without it.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session.
    pub fn move_queued(
        &self,
        session_id: &str,
        index: usize,
        shown: &str,
        to: usize,
    ) -> Result<(), SessionError> {
        self.sessions.move_queued(session_id, index, shown, to)
    }

    /// The user edits a message that waits for the end of the turn, if it still waits, and
    /// gets all of it. It is not sent meanwhile, nor are those behind it.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session.
    pub fn edit_queued(
        &self,
        session_id: &str,
        index: usize,
        shown: &str,
    ) -> Result<Option<Outgoing>, SessionError> {
        self.sessions.edit_queued(session_id, index, shown)
    }

    /// Gives up editing a message that waits: it stays as it was.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session.
    pub fn leave_queued(&self, session_id: &str) -> Result<(), SessionError> {
        self.sessions.leave_queued(session_id)
    }

    /// Stops one subagent or shell that runs beside the turn of a session. The turn and
    /// all other work go on.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session or Claude Code does not take the request.
    pub fn stop_task(&self, session_id: &str, task_id: &str) -> Result<(), SessionError> {
        self.sessions.stop_task(session_id, task_id)
    }

    /// Takes one piece of work off a session without asking Claude Code: for work it no
    /// longer knows, so a stop never ends it.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session.
    pub fn forget_task(&self, session_id: &str, task_id: &str) -> Result<(), SessionError> {
        self.sessions.forget_task(session_id, task_id)
    }

    /// Takes the session back from its terminal.
    ///
    /// # Errors
    ///
    /// Fails if the session is not in a terminal.
    pub fn close_terminal(&self, session_id: &str) -> Result<Session, SessionError> {
        self.sessions.close_terminal(session_id)
    }

    /// The commands the session takes when a message starts with `/`: Tower's own, those of
    /// Claude Code and the skills of the user, the project and plugins.
    pub fn slash_commands(&self, session_id: &str) -> Vec<SlashCommand> {
        tower_commands::before(&self.texts, self.sessions.slash_commands(session_id))
    }

    /// Runs a command of Tower's own, named without its slash.
    ///
    /// # Errors
    ///
    /// Fails if Tower has no such command or cannot do what it says.
    pub fn run_tower_command(&self, name: &str) -> io::Result<CommandOutcome> {
        let command =
            TowerCommand::named(name).ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))?;

        match command.effect() {
            Effect::OpenLink(address) => self.open_link(address).map(|()| CommandOutcome::Done),
            Effect::ShowGame => Ok(CommandOutcome::ShowGame),
        }
    }

    /// The conversation of a session, or `None` if Tower has no such session.
    pub fn conversation(&self, session_id: &str) -> Option<Vec<Entry>> {
        self.sessions.conversation(session_id)
    }

    /// How much memory the process with this id and those it started hold, in megabytes.
    /// `None` if the system does not say.
    pub fn memory_megabytes(&self, process_id: u32) -> Option<u32> {
        memory::used_megabytes(self.file_system.as_ref(), process_id)
    }

    /// A file's text for looking at it. A relative path is taken from `base`.
    pub fn file_view(&self, base: Option<&Path>, path: &str) -> FileView {
        file_view::view(self.file_system.as_ref(), base, path)
    }

    /// A picture a document shows, as a `data:` URL. A relative path is taken from the folder
    /// the document lies in. `None` if there is no such picture to show.
    pub fn file_image(&self, document: Option<&Path>, path: &str) -> Option<String> {
        file_view::image(self.file_system.as_ref(), document, path)
    }

    /// The Git stashes of a project folder, the newest first. Empty if it has none or is no
    /// repository.
    pub fn stashes(&self, project: &Path) -> Vec<Stash> {
        let mut stashes = git_stash::list(self.git.as_ref(), project);
        if !stashes.is_empty() {
            stash_origin::mark(&mut stashes, &self.resumable.project_timeline(project));
        }

        stashes
    }

    /// What a stash of a project folder contains, or `None` if there is no such stash.
    pub fn stash_content(&self, project: &Path, index: u32) -> Option<StashContent> {
        git_stash::show(self.git.as_ref(), project, index)
    }

    /// How much of each account's limits is used at the given time (seconds since 1970).
    /// Empty until Claude Code has said so in a session of Tower.
    pub fn usage(&self, now_seconds: u32) -> Vec<AccountUsage> {
        self.in_account_order(&self.sessions.usage(now_seconds))
    }

    /// What a session changed (files, branches, commits, pushes, stashes), oldest first.
    pub fn session_timeline(&self, session_id: &str) -> Vec<TimelineEntry> {
        self.sessions.timeline(session_id)
    }

    /// What all sessions of a project folder changed, oldest first.
    pub fn project_timeline(&self, project: &Path) -> Vec<TimelineEntry> {
        self.resumable.project_timeline(project)
    }

    /// What all sessions of all projects changed, oldest first.
    pub fn global_timeline(&self) -> Vec<TimelineEntry> {
        let projects: Vec<PathBuf> = self
            .projects()
            .into_iter()
            .map(|project| PathBuf::from(project.path))
            .collect();

        self.resumable.global_timeline(&projects)
    }

    /// One tool call of a session with all of its input and output, or `None` if it is not
    /// known.
    pub fn tool_call(&self, session_id: &str, tool_id: &str) -> Option<ToolCall> {
        self.sessions.tool_call(session_id, tool_id)
    }

    /// What one agent of a workflow did: the workflow that the tool call of the session
    /// started. `None` if there is no such call or agent, or its steps cannot be found.
    pub fn workflow_steps(
        &self,
        session_id: &str,
        tool_id: &str,
        agent_id: &str,
    ) -> Option<Vec<crate::conversation::Step>> {
        self.sessions
            .workflow_steps(self.file_system.as_ref(), session_id, tool_id, agent_id)
    }

    /// The picture a tool call of a session read or wrote, or `None` if it is about none.
    pub fn tool_picture(&self, session_id: &str, tool_id: &str) -> Option<ToolPicture> {
        self.sessions
            .tool_picture(self.file_system.as_ref(), session_id, tool_id)
    }

    /// Sends a message to the session.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session or the message is blank.
    pub fn send_message(&self, session_id: &str, text: &str) -> Result<(), SessionError> {
        self.sessions.send(session_id, text)
    }

    /// Closes the session. Its transcript stays, so it can be taken up again.
    ///
    /// # Errors
    ///
    /// Fails if there is no such session, or if Claude is working in it and `even_at_work`
    /// is not set.
    pub fn close_session(&self, session_id: &str, even_at_work: bool) -> Result<(), SessionError> {
        self.sessions.close(session_id, even_at_work)
    }

    /// The number of sessions Claude is working in, if the user should be warned of them
    /// before Tower quits (spec 0001, L2). `None` if Tower can quit right away.
    pub fn quit_warning(&self) -> Option<u32> {
        Some(self.sessions.at_work()).filter(|at_work| *at_work > 0)
    }

    /// The size the window had when Tower last ran, or `None` if none is known.
    pub fn window_size(&self) -> Option<WindowSize> {
        self.window_size.size()
    }

    /// The window has this size now.
    pub fn remember_window_size(&self, size: WindowSize) {
        self.window_size.remember(size);
    }

    /// Writes the window's size down, so it is back after a restart.
    pub fn save_window_size(&self) {
        self.window_size.save(self.file_system.as_ref());
    }

    /// Ends all processes Tower started, for when it quits.
    pub fn end_processes(&self) {
        self.sessions.end_processes();
        // After Claude is gone nothing holds a file back any more.
        if let Some(editing) = &self.editing {
            editing.save_all();
        }
        if let Some(dictation) = &self.dictation {
            dictation.end();
        }
    }

    /// Answers a request for a permission.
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
        self.sessions
            .decide_permission(session_id, request_id, allow)
    }

    /// Answers Claude's questions: per question what the user picked, in their order.
    ///
    /// # Errors
    ///
    /// Fails if the session has no such open request, the answers do not fit the questions,
    /// or Claude Code does not take the answer.
    pub fn answer_questions(
        &self,
        session_id: &str,
        request_id: &str,
        picked: &[Vec<String>],
    ) -> Result<(), SessionError> {
        self.sessions
            .answer_questions(session_id, request_id, picked)
    }

    /// Locks, also after another thread panicked while holding the lock: every change to the
    /// projects is complete or undone before the lock is released.
    fn lock_projects(&self) -> MutexGuard<'_, Projects> {
        self.projects.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The file with the projects in Tower's folder.
const PROJECTS_FILE: &str = "projects.toml";
/// Tower's own file with the open sessions, inside its config folder.
const SESSIONS_FILE: &str = "sessions.toml";
const USAGE_FILE: &str = "usage.json";
/// Which language servers the user switched on (spec 0035).
const LANGUAGE_SERVERS_FILE: &str = "language-servers.json";
/// The accounts the user added, next to `main`.
const ACCOUNTS_FILE: &str = "accounts.json";
const WINDOW_FILE: &str = "window.json";
const TEMPLATES_FILE: &str = "templates.json";
const FAVORITES_FILE: &str = "favorites.json";
/// What the user has reached in the game (spec 0050).
const GAME_FILE: &str = "game.json";
const LINKS_FILE: &str = "links.json";
const SLASH_COMMANDS_FILE: &str = "slash-commands.json";
const SESSION_NAMES_FILE: &str = "session-names.json";

/// Why the core could not start.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StartError {
    Catalog(CatalogError),
    Theme(ThemeError),
    /// Neither `XDG_CONFIG_HOME` nor `HOME` says where Tower may keep its data.
    NoConfigFolder,
    Projects(ProjectError),
}

impl fmt::Display for StartError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            StartError::Catalog(error) => write!(formatter, "Tower cannot start: {error}"),
            StartError::Theme(error) => write!(formatter, "Tower cannot start: {error}"),
            StartError::NoConfigFolder => write!(
                formatter,
                "Tower cannot start: neither XDG_CONFIG_HOME nor HOME names a folder for its data"
            ),
            StartError::Projects(error) => write!(formatter, "Tower cannot start: {error}"),
        }
    }
}

impl std::error::Error for StartError {}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;
    use crate::file_system::MemoryFileSystem;
    use crate::i18n::TextKey;
    use crate::running_sessions::FixedRunningSessions;
    use crate::session::testing::{FakeClaude, RecordedEvents};

    pub(super) fn outside(files: &Arc<MemoryFileSystem>) -> Outside {
        Outside {
            file_system: files.clone(),
            running_sessions: Arc::new(FixedRunningSessions::default()),
            claude: Arc::new(FakeClaude::new()),
            git: Arc::new(crate::git_stash::FakeGit::new()),
            programs: Arc::new(crate::programs::RecordingPrograms::default()),
            terminals: Arc::new(crate::terminal::NoTerminals),
            session_events: Arc::new(RecordedEvents::default()),
            new_session_id: Arc::new(|| "new-id".to_string()),
            now: Arc::new(|| 0),
        }
    }

    /// An environment with a language and a home folder.
    struct Language(&'static str);

    impl Environment for Language {
        fn variable(&self, name: &str) -> Option<String> {
            match name {
                "LANG" => Some(self.0.to_string()),
                "HOME" => Some("/home/me".to_string()),
                _ => None,
            }
        }
    }

    struct Nothing;

    impl Environment for Nothing {
        fn variable(&self, _name: &str) -> Option<String> {
            None
        }
    }

    fn start(language: &'static str, files: &Arc<MemoryFileSystem>) -> Core {
        Core::start(&Language(language), outside(files), "1.2.3").unwrap()
    }

    pub(super) fn german() -> Core {
        start("de_DE.UTF-8", &Arc::new(MemoryFileSystem::new()))
    }

    /// A core on a machine that has these programs, and what it started there.
    fn with_programs(installed: &[&str]) -> (Core, Arc<crate::programs::RecordingPrograms>) {
        let programs = Arc::new(crate::programs::RecordingPrograms::with(installed));
        let outside = Outside {
            programs: programs.clone(),
            ..outside(&Arc::new(MemoryFileSystem::new()))
        };
        let core = Core::start(&Language("de_DE.UTF-8"), outside, "1.2.3").unwrap();

        (core, programs)
    }

    #[test]
    fn offers_towers_own_commands_to_a_session_that_named_none() {
        let commands = german().slash_commands("no-such-session");

        assert_eq!(commands[0].name, "claude:account");
        assert!(commands[0].tower);
    }

    #[test]
    fn the_account_command_opens_the_account_at_claude_in_the_browser() {
        let (core, programs) = with_programs(&["xdg-open"]);

        let outcome = core.run_tower_command("claude:account").unwrap();

        assert_eq!(outcome, CommandOutcome::Done);

        assert_eq!(
            programs.started(),
            ["xdg-open https://claude.ai/new#settings/account"]
        );
    }

    #[test]
    fn the_game_command_starts_nothing_and_lets_the_window_show_the_game() {
        let (core, programs) = with_programs(&["xdg-open"]);

        let outcome = core.run_tower_command("tower:game").unwrap();

        assert_eq!(outcome, CommandOutcome::ShowGame);
        assert_eq!(programs.started(), Vec::<String>::new());
    }

    #[test]
    fn runs_no_command_that_is_not_towers() {
        let (core, programs) = with_programs(&["xdg-open"]);

        let error = core.run_tower_command("compact").unwrap_err();

        assert_eq!(error.kind(), io::ErrorKind::NotFound);
        assert_eq!(programs.started(), Vec::<String>::new());
    }

    #[test]
    fn the_app_shell_says_whether_tower_was_built_for_development() {
        assert!(!german().app_shell().development);
        assert!(german().in_development().app_shell().development);
    }

    #[test]
    fn the_app_shell_carries_the_given_version() {
        assert_eq!(german().app_shell().version, "1.2.3");
    }

    #[test]
    fn the_app_shell_speaks_the_language_of_the_environment() {
        let german = german().app_shell();
        let english = start("en_US.UTF-8", &Arc::new(MemoryFileSystem::new())).app_shell();

        assert_eq!(german.locale, Locale::German);
        assert_eq!(english.locale, Locale::English);
        assert_ne!(
            german.texts.text(TextKey::ConsoleEmptyTitle),
            english.texts.text(TextKey::ConsoleEmptyTitle)
        );
    }

    #[test]
    fn the_app_shell_names_the_permission_modes_a_session_can_change_to() {
        assert_eq!(
            german().app_shell().permission_modes,
            PermissionMode::OFFERED
        );
    }

    #[test]
    fn a_session_changes_its_permission_mode_to_the_given_one_or_to_the_next() {
        let core = german();
        let session = core.start_fresh_session(Path::new("/work/tower"));

        let set = core
            .set_permission_mode(&session.id, PermissionMode::AcceptEdits)
            .unwrap();
        let next = core.next_permission_mode(&session.id).unwrap();

        assert_eq!(
            set.details.permission_mode,
            Some(PermissionMode::AcceptEdits)
        );
        assert_eq!(next.details.permission_mode, Some(PermissionMode::Plan));
    }

    #[test]
    fn the_app_shell_carries_the_default_theme() {
        assert_eq!(german().app_shell().theme.id, "default");
    }

    #[test]
    fn projects_are_kept_in_towers_folder_and_survive_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder("/work/tower");
        let core = start("de_DE.UTF-8", &files);

        core.add_project(Path::new("/work/tower")).unwrap();

        let file = PathBuf::from("/home/me/.config/tower/projects.toml");
        assert!(files.read_text(&file).unwrap().is_some());
        assert_eq!(start("de_DE.UTF-8", &files).projects(), core.projects());
    }

    #[test]
    fn a_removed_project_is_no_longer_listed() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder("/work/tower");
        let core = start("de_DE.UTF-8", &files);
        core.add_project(Path::new("/work/tower")).unwrap();

        core.remove_project(Path::new("/work/tower")).unwrap();

        assert_eq!(core.projects(), []);
    }

    #[test]
    fn finds_the_resumable_sessions_of_a_project_in_claude_codes_folder() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            "/home/me/.claude/projects/-work-tower/aaa.jsonl",
            "{\"type\":\"ai-title\",\"aiTitle\":\"Earlier\"}",
        );
        let core = start("de_DE.UTF-8", &files);

        let sessions = core.resumable_sessions(Path::new("/work/tower"));

        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].title, "Earlier");
    }

    #[test]
    fn a_project_with_a_session_cannot_be_removed() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder("/work/tower");
        let core = start("de_DE.UTF-8", &files);
        core.add_project(Path::new("/work/tower")).unwrap();
        core.start_fresh_session(Path::new("/work/tower"));

        let result = core.remove_project(Path::new("/work/tower"));

        assert_eq!(result, Err(ProjectError::HasSessions));
        assert_eq!(core.projects().len(), 1);
    }

    #[test]
    fn a_session_that_is_open_in_tower_is_not_offered_for_resuming() {
        let files = Arc::new(MemoryFileSystem::new());
        for id in ["aaa", "bbb"] {
            files.add_file(
                format!("/home/me/.claude/projects/-work-tower/{id}.jsonl"),
                "{\"type\":\"ai-title\",\"aiTitle\":\"Earlier\"}",
            );
        }
        let core = start("de_DE.UTF-8", &files);

        core.resume_session(Path::new("/work/tower"), "aaa", "Earlier");

        let offered = core.resumable_sessions(Path::new("/work/tower"));
        assert_eq!(offered.len(), 1);
        assert_eq!(offered[0].session_id, "bbb");
    }

    #[test]
    fn the_sources_of_a_session_are_read_from_its_transcript_and_only_they_are_opened() {
        let files = Arc::new(MemoryFileSystem::new());
        let call = serde_json::json!({"type": "assistant", "message": {"content": [{
            "type": "tool_use", "id": "b1", "name": "Bash",
            "input": {"command": "curl -o /tmp/law.pdf https://example.org/law.pdf"}}]}});
        files.add_file(
            "/home/me/.claude/projects/-work-tower/aaa.jsonl",
            &call.to_string(),
        );
        let core = start("de_DE.UTF-8", &files);
        core.resume_session(Path::new("/work/tower"), "aaa", "Earlier");

        let sources = core.session_sources("aaa").unwrap();
        let opened = core.open_source_folder("aaa", "/etc/passwd");

        assert_eq!(sources.downloads[0].files[0].path, "/tmp/law.pdf");
        assert_eq!(
            opened.map_err(|error| error.kind()),
            Err(std::io::ErrorKind::PermissionDenied)
        );
        assert_eq!(core.session_sources("unknown"), None);
    }

    #[test]
    fn the_files_of_a_project_are_listed_and_found_in_the_folder_of_the_session() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file("/work/tower/src/main.rs", "fn main() {}");
        files.add_file("/work/tower/README.md", "# Tower");
        let call = serde_json::json!({"type": "assistant", "message": {"content": [{
            "type": "tool_use", "id": "r1", "name": "Read",
            "input": {"file_path": "/work/tower/README.md"}}]}});
        files.add_file(
            "/home/me/.claude/projects/-work-tower/aaa.jsonl",
            &call.to_string(),
        );
        let core = start("de_DE.UTF-8", &files);
        core.resume_session(Path::new("/work/tower"), "aaa", "Earlier");

        let tree = core.project_tree("aaa", &[String::new()], false).unwrap();
        let touched = core.find_project_files("aaa", "", false).unwrap();
        let named = core.find_project_files("aaa", "main", false).unwrap();
        let lines = core.find_project_text("aaa", "FN MAIN", false).unwrap();

        assert_eq!(tree.folders[0].entries.len(), 2);
        assert_eq!(touched.files[0].path, "README.md");
        assert_eq!(named.files[0].path, "src/main.rs");
        assert_eq!(lines.lines[0].path, "src/main.rs");
        assert_eq!(core.project_tree("unknown", &[], false), None);
    }

    #[test]
    fn does_not_start_without_a_folder_for_its_data() {
        let result = Core::start(
            &Nothing,
            outside(&Arc::new(MemoryFileSystem::new())),
            "1.2.3",
        );

        assert!(matches!(result, Err(StartError::NoConfigFolder)));
    }

    #[test]
    fn does_not_start_if_the_projects_cannot_be_read() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file("/home/me/.config/tower/projects.toml", "projects = 3");

        let result = Core::start(&Language("de_DE.UTF-8"), outside(&files), "1.2.3");

        assert!(matches!(result, Err(StartError::Projects(_))));
    }
}
