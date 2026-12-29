// The UI's only way to the core (Coding Guidelines, rule O3). No other module imports from
// Tauri or from the generated files.
//
// Outside the Tauri window (browser, tests, screenshots) the bridge answers with example data
// that is generated from the core, so the UI runs without one (ADR 0008).

import { createExampleBridge } from './example';
import { commands } from './generated/bindings';
import { listen, TauriEvent } from '@tauri-apps/api/event';
import type {
  Fetched,
  CheckedOut,
  Pulled,
  Pushed,
  PushPreview,
  CommitDetail,
  CommitFile,
  GitAuthor,
  GitLogFilter,
  GitLogPage,
  GitRefs,
  RemoteDistance,
  Lane,
  Dictated,
  DictationSetup,
  LinkSettings,
  LinkSetup,
  Locale,
  Release,
  SpeechModel,
  LanguageServerKind,
  LanguageServerState,
  CodePlace,
  CodeToken,
  Outgoing,
  Favorite,
  Template,
  SlashCommand,
  CommandOutcome,
  Account,
  ForgeLogin,
  MergeRequestBadge,
  MergeRequestHome,
  MergeRequestFilter,
  MergeRequestList,
  MergeRequestReview,
  MergeRequestMark,
  ReviewDiff,
  CommitChanges,
  DraftComment,
  ApproveResult,
  ForgeUser,
  AccountUsage,
  ContextUsage,
  AppShell,
  ConversationChange,
  Entry,
  PermissionMode,
  Project,
  ResumableSession,
  Session,
  Existing,
  AudioFile,
  FileView,
  UpdateState,
  PluginCheck,
  HookTool,
  ClaudeUpdateOutcome,
  ClaudeUpdateState,
  TextDocument,
  FileDiff,
  RecentSession,
  SessionActivity,
  SessionConflict,
  SessionFiles,
  ProjectTree,
  FoundFiles,
  FoundLines,
  SessionSources,
  Stash,
  StashContent,
  TimelineEntry,
  ToolCall,
  ToolPicture,
  SearchResult,
  EditDecision,
  EditedFile,
  MergePart,
  OpenedFile,
  CodeCompletionInfo,
  CodeCompletions,
  CodeName,
  CodeProblem,
  RenamePreview,
  CodeSupport,
  Step,
} from './generated/bindings';

export type {
  ChangedLines,
  CodeSupport,
  CodeCompletion,
  CodeCompletionInfo,
  CodeCompletions,
  CodeEdit,
  CodeName,
  CodeProblem,
  CodeRange,
  RenameError,
  RenamePreview,
  EditDecision,
  EditDecisionError,
  EditStatus,
  EditedFile,
  Locked,
  MergePart,
  MergeSide,
  OpenedFile,
  PastedPart,
  Fetched,
  CheckedOut,
  Pulled,
  Pushed,
  PushPreview,
  RemoteError,
  RemoteProblem,
  CommitDetail,
  CommitFile,
  GitAuthor,
  GitLogCommit,
  GitLogFilter,
  GitLogPage,
  GitRef,
  GitRefs,
  RemoteDistance,
  GraphLine,
  GraphRow,
  Lane,
  BashChanges,
  ChangedFile,
  FileChange,
  Dictated,
  DictationError,
  DictationSetup,
  ModelChoice,
  ModelError,
  Release,
  SpeechModel,
  InstallError,
  LanguageServerKind,
  LanguageServerState,
  CodePlace,
  CodeToken,
  EngineProblem,
  AttachmentError,
  ImageAttachment,
  Outgoing,
  SendError,
  Favorite,
  FavoriteError,
  Template,
  TemplateError,
  SearchHit,
  SearchResult,
  SessionHits,
  Speaker,
  DiscardError,
  FileAction,
  FileDiff,
  RecentSession,
  SessionActivity,
  GitState,
  OtherSession,
  SessionConflict,
  SessionFile,
  SessionFiles,
  ProjectTree,
  ProjectFolder,
  ProjectEntry,
  FoundFile,
  FoundFiles,
  FoundLine,
  FoundLines,
  TextPart,
  SessionSources,
  SourceFile,
  FilePlace,
  OriginLink,
  PageAnswer,
  Subagent,
  WebPage,
  WebSearch,
  Step,
  Workflow,
  WorkflowAgent,
  WorkflowPhase,
  WorkflowStatus,
  Worktree,
  AgentState,
  SlashCommand,
  CommandOutcome,
  SessionDetails,
  PermissionMode,
  LinkSettings,
  LinkSettingsError,
  LinkSetup,
  BackgroundTask,
  Existing,
  AudioFile,
  FileView,
  PdfError,
  PdfFile,
  UpdateState,
  PluginCheck,
  HookSourceError,
  HookTool,
  HookUse,
  ToolSource,
  ToolState,
  ClaudeUpdateOutcome,
  ClaudeUpdateState,
  TextDocument,
  TimelineEntry,
  TimelineEvent,
  TimelineKind,
  Account,
  ForgeError,
  MergeRequestBadge,
  MergeRequestHome,
  MergeRequestFilter,
  MergeRequestList,
  MergeRequestRow,
  MergeRequestReview,
  MergeRequestMark,
  MergeRequestNews,
  NewsKind,
  CommentPlace,
  Discussion,
  DraftComment,
  DraftInReview,
  LineRef,
  Note,
  ReviewDiscussion,
  ApproveFailure,
  ApproveResult,
  ApproveStep,
  ForgeUser,
  MergeRequestScope,
  ReviewChange,
  ReviewCommit,
  ReviewDiff,
  ReviewFile,
  CommitChanges,
  MyReview,
  PipelineState,
  Ticket,
  ChangeSize,
  ForgeKind,
  ForgeLogin,
  LoginWay,
  AccountError,
  AccountUsage,
  UsageError,
  ContextCategory,
  ContextError,
  ContextSection,
  ContextUsage,
  Limit,
  Stash,
  StashContent,
  AppShell,
  ConversationChange,
  Entry,
  Notice,
  Session,
  SessionState,
  ToolCall,
  ToolPicture,
  ToolField,
  ToolOutcome,
  Answer,
  Decision,
  Question,
  QuestionOption,
  Locale,
  Project,
  ProjectError,
  ResumableSession,
  SignalColors,
  SurfaceColors,
  TextColors,
  TextKey,
  Texts,
  Theme,
  ThemeColors,
} from './generated/bindings';

export {
  createExampleBridge,
  EXAMPLE_CLAUDE_UPDATE,
  EXAMPLE_HOOK_TOOLS,
  EXAMPLE_PLUGINS,
  EXAMPLE_UPDATE,
} from './example';

/** What the title bar does with the window. */
export type WindowFrame = Pick<
  Bridge,
  'startWindowDrag' | 'minimizeWindow' | 'toggleMaximizeWindow' | 'closeWindow'
>;

/**
 * What happens with files the user drags from the file manager over the window. Only a drop
 * names the files, with their whole paths.
 */
export type FileDrag = { kind: 'enter' } | { kind: 'leave' } | { kind: 'drop'; paths: string[] };

/** Everything the UI can ask of the core. */
export interface Bridge {
  /** What the UI needs before it can draw anything. */
  loadAppShell(): Promise<AppShell>;
  /** All projects, in the order they were added. */
  listProjects(): Promise<Project[]>;
  /** Lets the user pick a folder with the system's dialog. `null` if they cancel. */
  chooseFolder(): Promise<string | null>;
  /**
   * Makes the folder a project. If it already is one, that project is returned.
   * Rejects with a `ProjectError`.
   */
  addProject(path: string): Promise<Project>;
  /** Takes the project out of Tower. Rejects with a `ProjectError`. */
  removeProject(path: string): Promise<void>;
  /** Puts the project at `position` in the list, counted from 0. Rejects with a `ProjectError`. */
  moveProject(path: string, position: number): Promise<void>;
  /** All accounts, the one of Claude Code's own folder first. */
  listAccounts(): Promise<Account[]>;
  /**
   * Adds an account with this name for a config folder of Claude Code. Rejects with an
   * `AccountError`.
   */
  addAccount(name: string, path: string): Promise<Account>;
  /**
   * Takes the account out of Tower. Rejects with an `AccountError`, e.g. while sessions run
   * on the account.
   */
  removeAccount(name: string): Promise<void>;
  /**
   * Every GitLab and GitHub of the projects, with whom Tower is signed in as there (spec 0027,
   * Z6). Asks the hosts it does not know yet, so it takes a moment the first time.
   */
  /** The projects whose merge requests can be reviewed in Tower, for links. */
  mergeRequestHomes(): Promise<MergeRequestHome[]>;
  listForgeLogins(): Promise<ForgeLogin[]>;
  /**
   * Signs in at the instance anew, over SSH or with `gh`. Rejects with a `ForgeError`, with
   * `needsToken` if the user has to paste a token.
   */
  forgeSignIn(host: string): Promise<ForgeLogin>;
  /** Signs in with a token the user pasted. Rejects with a `ForgeError`. */
  forgeSignInWithToken(host: string, token: string): Promise<ForgeLogin>;
  /** Forgets the token of the instance. Rejects with a `ForgeError`. */
  forgeSignOut(host: string): Promise<ForgeLogin>;
  /** Opens the page where a token is made, in the browser. Rejects with a `ForgeError`. */
  openForgeTokenPage(host: string): Promise<void>;
  /**
   * What the button for merge requests in the title bar shows (spec 0027, O1); `null` if the
   * project lives on neither GitLab nor GitHub.
   */
  mergeRequestBadge(projectPath: string): Promise<MergeRequestBadge | null>;
  /**
   * The merge requests of the project, filtered and searched for `text`. The first time they
   * are fetched from the server. Without `filter` the one kept for the project counts.
   * Rejects with a `ForgeError`; no network is no error but `offline` in the list.
   */
  mergeRequests(
    projectPath: string,
    filter: MergeRequestFilter | null,
    text: string,
  ): Promise<MergeRequestList>;
  /** Fetches the merge requests anew; after "fetch all" with their commits. */
  fetchMergeRequests(projectPath: string, withCommits: boolean): Promise<MergeRequestList>;
  /**
   * The review of a merge request: overview, files and commits (spec 0027, R1). The first
   * time it is fetched anew. Rejects with a `ForgeError`.
   */
  mergeRequestReview(projectPath: string, number: number): Promise<MergeRequestReview>;
  /**
   * The diff of one file of a review from `base` to `head` over the whole file (D2, D3),
   * with the lines that came since `reviewed`, the head the user last reviewed (D5).
   */
  mergeRequestDiff(
    projectPath: string,
    base: string,
    head: string,
    path: string,
    oldPath: string | null,
    ignoreBlanks: boolean,
    reviewed: string | null,
  ): Promise<ReviewDiff | null>;
  /** The open merge requests as the Git log marks them (O3, O4); asks no server. */
  mergeRequestMarks(projectPath: string): Promise<MergeRequestMark[]>;
  /** The changes of one commit of a merge request (C2); `null` for the first commit. */
  mergeRequestCommit(projectPath: string, id: string): Promise<CommitChanges | null>;
  /** Marks a file of a review as seen or not (D6) and gives the review as it is then. */
  setReviewFileSeen(
    projectPath: string,
    number: number,
    path: string,
    seen: boolean,
  ): Promise<MergeRequestReview>;
  /** Puts a comment into the draft of a review or changes it; without text it goes (K3, K4). */
  saveDraftComment(
    projectPath: string,
    number: number,
    comment: DraftComment,
  ): Promise<MergeRequestReview>;
  deleteDraftComment(projectPath: string, number: number, id: string): Promise<MergeRequestReview>;
  /** Sends the comments of the draft together (K3). */
  sendDraft(projectPath: string, number: number): Promise<MergeRequestReview>;
  /** Sends one comment at once (K3). */
  sendComment(
    projectPath: string,
    number: number,
    comment: DraftComment,
  ): Promise<MergeRequestReview>;
  /** Answers in a discussion (I2). */
  replyToDiscussion(
    projectPath: string,
    number: number,
    discussion: string,
    body: string,
  ): Promise<MergeRequestReview>;
  /** Marks a discussion as done or opens it again (I2). */
  resolveDiscussion(
    projectPath: string,
    number: number,
    discussion: string,
    resolved: boolean,
  ): Promise<MergeRequestReview>;
  /** The members of the project whose name holds the search, to pick reviewers (A1). */
  mergeRequestMembers(projectPath: string, search: string): Promise<ForgeUser[]>;
  /** Makes these users, by user name, the reviewers (A1). */
  setMergeRequestReviewers(
    projectPath: string,
    number: number,
    reviewers: string[],
  ): Promise<MergeRequestReview>;
  /** Approves with a comment and, if wanted, the draft (A4); tells the parts that failed. */
  approveMergeRequest(
    projectPath: string,
    number: number,
    comment: string,
    resolve: boolean,
    withDraft: boolean,
  ): Promise<ApproveResult>;
  /** Takes the user's approve back (A5). */
  unapproveMergeRequest(projectPath: string, number: number): Promise<MergeRequestReview>;
  /** Where Jira is, to link tickets. */
  jiraAddress(): Promise<string | null>;
  setJiraAddress(address: string): Promise<void>;
  /**
   * The earlier sessions of the project folder on the account that can be taken up, the most
   * recent first. Without an account those of Claude Code's own folder.
   */
  listResumableSessions(projectPath: string, account?: string | null): Promise<ResumableSession[]>;
  /** All sessions, in the order they were opened. */
  listSessions(): Promise<Session[]>;
  /**
   * Opens a session that begins empty in the project folder, on the account. Without an
   * account it runs on that of Claude Code's own folder.
   */
  /** Without `account` the session runs on Claude Code's own; without `model` its settings
   * choose the model. */
  startFreshSession(
    projectPath: string,
    account?: string | null,
    model?: string | null,
  ): Promise<Session>;
  /**
   * Opens an earlier session of the project folder with its conversation so far. `account`
   * is the one it was listed for.
   */
  resumeSession(
    projectPath: string,
    sessionId: string,
    title: string,
    account?: string | null,
  ): Promise<Session>;
  /** Gives the session a name of the user's; a blank one brings Claude Code's title back. */
  renameSession(sessionId: string, name: string): Promise<Session>;
  /** Pins the session before the others of its project, or takes the pin away. */
  pinSession(sessionId: string, pinned: boolean): Promise<Session>;
  /** Mutes the session, so it does not ask for attention, or lets it ask again. */
  muteSession(sessionId: string, muted: boolean): Promise<Session>;
  /**
   * Hands the session to a real terminal, where Claude Code runs `command` first if there is
   * one. Fails with a `SessionError`, e.g. while Claude is working in the session.
   */
  openTerminal(
    sessionId: string,
    command: string | null,
    rows: number,
    columns: number,
  ): Promise<Session>;
  /** Hands the terminal of the session what the user typed. */
  writeTerminal(sessionId: string, input: string): Promise<void>;
  /** Tells the terminal of the session the new size of its screen. */
  resizeTerminal(sessionId: string, rows: number, columns: number): Promise<void>;
  /** Takes the session back from its terminal. */
  closeTerminal(sessionId: string): Promise<Session>;
  /** Calls `listener` with what the program in a session's terminal wrote to its screen. */
  onTerminalOutput(listener: (sessionId: string, bytes: Uint8Array) => void): void;
  /** The conversation of a session, or `null` if Tower has no such session. */
  loadConversation(sessionId: string): Promise<Entry[] | null>;
  /** The commands and skills the session takes when a message starts with `/`. */
  loadSlashCommands(sessionId: string): Promise<SlashCommand[]>;
  /** Runs a command of Tower's own, named without its slash, and says what became of it. */
  runTowerCommand(name: string): Promise<CommandOutcome>;
  /** What the user reached in the game (spec 0050), or `null` for a new game. */
  loadGameState(): Promise<string | null>;
  /** Keeps what the user reached in the game. Rejects if it cannot be written. */
  keepGameState(state: string): Promise<void>;
  /** One tool call with all of its input and output, or `null` if it is not known. */
  loadToolCall(sessionId: string, toolId: string): Promise<ToolCall | null>;
  /**
   * What one agent of the workflow a tool call started did, or `null` if that is not known
   * (spec 0032).
   */
  loadWorkflowSteps(sessionId: string, toolId: string, agentId: string): Promise<Step[] | null>;
  /** The picture a tool call read or wrote, or `null` if it is about none. */
  loadToolPicture(sessionId: string, toolId: string): Promise<ToolPicture | null>;
  /**
   * An image the user sent along with a message, or one that waits to go, as a `data:` URL.
   * `null` if the session has no image with this id.
   */
  loadMessageImage(sessionId: string, imageId: string): Promise<string | null>;
  /** How much of each account's limits is used. Empty until Claude Code has said so. */
  loadUsage(): Promise<AccountUsage[]>;
  /**
   * Asks Claude Code how much of the account's limits is used right now and gives what is
   * known about the account after that. Rejects with a `UsageError` if that fails.
   */
  refreshUsage(account: string): Promise<AccountUsage>;
  /**
   * What fills the context of a session, as Claude Code tells it with `/context` (spec 0040).
   * Rejects with a `ContextError` if that fails.
   */
  sessionContext(sessionId: string): Promise<ContextUsage>;
  /** How much memory Tower uses right now, in megabytes. `null` if the system does not say. */
  loadMemory(): Promise<number | null>;
  /** A file's text for looking at it. A relative path is taken from the project folder. */
  loadFile(path: string, projectPath: string | null): Promise<FileView>;
  /**
   * A picture a document shows, as a `data:` URL. A relative path is taken from the folder
   * the document lies in. `null` if there is no such picture to show.
   */
  loadFileImage(path: string, documentPath: string | null): Promise<string | null>;
  /** A sound file for playing it. A relative path is taken from the project folder. */
  loadAudio(path: string, projectPath: string | null): Promise<AudioFile>;
  /** What a PDF holds, as base64. `null` if it is gone, too large or no PDF. */
  loadPdf(path: string): Promise<string | null>;
  /**
   * Unpacks a file that lies in a PDF for looking at it and says where it lies. A file is
   * named by its place in the list and its name. Rejects with a `PdfError`.
   */
  viewPdfFile(path: string, index: number, name: string): Promise<string>;
  /** Opens such a file in the desktop's program for it. Rejects with a `PdfError`. */
  openPdfFile(path: string, index: number, name: string): Promise<void>;
  /** Asks where to save such a file. `false` if cancelled. Rejects with a `PdfError`. */
  savePdfFile(path: string, index: number, name: string): Promise<boolean>;
  /**
   * Saves all files of a PDF into the folder. With `ask` nothing is written if some are there
   * already; their names are the answer. Rejects with a `PdfError`.
   */
  savePdfFiles(path: string, folder: string, existing: Existing): Promise<string[]>;
  /** Asks where to save a copy of a PDF. `false` if cancelled. Rejects with a `PdfError`. */
  savePdf(path: string): Promise<boolean>;
  /**
   * Opens an address on the web in the user's browser, and the file of a `file://` address in
   * the program the desktop has for it. Says whether that worked; a program is not opened.
   */
  openLink(address: string): Promise<boolean>;
  /**
   * Opens a page a session wrote (an `.htm` or `.html` file) in the user's browser. `false`
   * if that did not work.
   */
  openPage(path: string): Promise<boolean>;
  /**
   * Those of the names from the text of an answer that are a page or a PDF and there as a
   * file. A name without a root is looked for in the folder.
   */
  findTextDocuments(folder: string | null, names: string[]): Promise<TextDocument[]>;
  /** Whether there is a newer Tower than this one. `null` if that cannot be found out. */
  checkForUpdate(): Promise<UpdateState | null>;
  /**
   * Whether the plugins of Claude Code are up to date. `null` if none are installed. Takes
   * a while: Claude Code refreshes its catalogs first.
   */
  checkPluginUpdates(): Promise<PluginCheck | null>;
  /**
   * The tools in the hooks of Claude Code, by name. Takes a moment: each is asked for its
   * version.
   */
  hookTools(): Promise<HookTool[]>;
  /**
   * Names the repository at GitHub a tool of the hooks comes from; an empty text forgets it.
   * Rejects with a `HookSourceError`.
   */
  setHookToolRepository(tool: string, repository: string): Promise<void>;
  /**
   * Whether there is a newer Claude Code than the installed one. `null` if that cannot be
   * found out.
   */
  checkClaudeUpdate(): Promise<ClaudeUpdateState | null>;
  /** Lets Claude Code update itself and says how that ended. Takes as long as the update. */
  updateClaudeCode(): Promise<ClaudeUpdateOutcome>;
  /** The browsers and profiles a link can open in, and what is set. */
  loadLinkSetup(): Promise<LinkSetup>;
  /** Sets how links open. Rejects with a `LinkSettingsError`. */
  setLinks(settings: LinkSettings): Promise<void>;
  /** What a session changed (files, branches, commits, pushes, stashes), oldest first. */
  loadSessionTimeline(sessionId: string): Promise<TimelineEntry[]>;
  /** What all sessions of a project changed, oldest first. */
  loadProjectTimeline(projectPath: string): Promise<TimelineEntry[]>;
  /** What all sessions of all projects changed, oldest first. */
  loadGlobalTimeline(): Promise<TimelineEntry[]>;
  /**
   * Looks for the text in the sessions of all projects: in what the user wrote, in Claude's
   * answers and in the titles, and with `withTools` in the tool calls. The most recently
   * active session comes first.
   */
  searchSessions(text: string, withTools: boolean): Promise<SearchResult>;
  /** Stops the turn the session is working on, with its subagents. */
  stopTurn(sessionId: string): Promise<void>;
  /**
   * Takes back the `index`-th message that waits for the end of the turn, if it is still the
   * one with the text `shown`. Rejects with a `SessionError`.
   */
  withdrawQueued(sessionId: string, index: number, shown: string): Promise<void>;
  /**
   * Puts the `index`-th message that waits to the place `to`, counted in the line without it,
   * if it is still the one with the text `shown`. Rejects with a `SessionError`.
   */
  moveQueued(sessionId: string, index: number, shown: string, to: number): Promise<void>;
  /**
   * The user edits the `index`-th message that waits, if it is still the one with the text
   * `shown`. The session names it as `edited` then, and it is not sent meanwhile, nor are
   * those behind it. Gives all of the message, or `null` if it no longer waits there. Rejects
   * with a `SessionError`.
   */
  editQueued(sessionId: string, index: number, shown: string): Promise<Outgoing | null>;
  /**
   * Puts what the user made of the message that is being edited in its place. Rejects with a
   * `SendError`.
   */
  saveQueued(sessionId: string, message: Outgoing): Promise<void>;
  /** Gives up editing: the message stays as it was. Rejects with a `SessionError`. */
  leaveQueued(sessionId: string): Promise<void>;
  /**
   * Stops one subagent or shell that runs beside the turn of the session. The turn and all
   * other work go on. Rejects with a `SessionError`.
   */
  stopTask(sessionId: string, taskId: string): Promise<void>;
  /**
   * Takes one piece of work off the session without asking Claude Code: for work it no
   * longer knows, so a stop never ends it. Rejects with a `SessionError`.
   */
  forgetTask(sessionId: string, taskId: string): Promise<void>;
  /**
   * Changes how much the session does without asking. A running process is asked to change
   * and the session shows the mode once it did; without one the next process starts in it.
   * Rejects with a `SessionError`.
   */
  setPermissionMode(sessionId: string, mode: PermissionMode): Promise<Session>;
  /** Changes the session to the permission mode that follows its own. */
  nextPermissionMode(sessionId: string): Promise<Session>;
  /** The Git stashes of a project, the newest first. */
  listStashes(projectPath: string): Promise<Stash[]>;
  /** What a stash of a project contains, or `null` if there is no such stash. */
  loadStash(projectPath: string, index: number): Promise<StashContent | null>;
  /** The branches and tags of a project. `null` if it is in no repository or Git is missing. */
  gitRefs(projectPath: string): Promise<GitRefs | null>;
  /** How far what is checked out is from its remotes: what to pull and to push. */
  gitDistance(projectPath: string): Promise<RemoteDistance>;
  /** Fetches all remotes. Rejects with a `RemoteError`. */
  gitFetch(projectPath: string): Promise<Fetched>;
  /** Moves a local branch forward to its upstream. Rejects with a `RemoteError`. */
  gitPull(projectPath: string, branch: string): Promise<Pulled>;
  /**
   * Checks out a branch, given by its id; one of a remote as a local branch that follows it.
   * Rejects with a `RemoteError`.
   */
  gitCheckout(projectPath: string, id: string): Promise<CheckedOut>;
  /**
   * What a push of the branch would do. `remote` is the choice for a branch that is new
   * there. Rejects with a `RemoteError`.
   */
  gitPushPreview(projectPath: string, branch: string, remote: string | null): Promise<PushPreview>;
  /** Pushes a branch that still stands at this commit. Rejects with a `RemoteError`. */
  gitPush(projectPath: string, branch: string, remote: string, commit: string): Promise<Pushed>;
  /** Stops the fetch, pull, push or checkout under way in a project. */
  gitCancel(projectPath: string): Promise<void>;
  /**
   * The next commits of a project's history, narrowed by the filter. `open` is what the page
   * before left open in the graph, empty for the first one.
   */
  gitLogPage(
    projectPath: string,
    filter: GitLogFilter,
    skip: number,
    count: number,
    open: (Lane | null)[],
  ): Promise<GitLogPage | null>;
  /** Everyone who wrote commits in a project, led by the user. */
  gitAuthors(projectPath: string): Promise<GitAuthor[]>;
  /** Files and folders of a project whose path holds the text. A folder ends in `/`. */
  gitPaths(projectPath: string, text: string): Promise<string[]>;
  /** A commit with the files it changed. */
  gitCommit(projectPath: string, id: string): Promise<CommitDetail | null>;
  /** The files that differ from before the oldest commit to the newest one. */
  gitRange(projectPath: string, oldest: string, newest: string): Promise<CommitFile[] | null>;
  /**
   * How one of these files differs. `root` is the folder the repository starts at, `before`
   * the path the file had before. `missing` says it is not there any more today.
   */
  gitCommitDiff(
    projectPath: string,
    root: string,
    oldest: string,
    newest: string,
    path: string,
    before: string | null,
  ): Promise<FileDiff | null>;
  /**
   * The files a session read, created, changed or deleted, the one touched last first, with
   * what Git says about each. `null` if Tower has no such session.
   */
  loadSessionFiles(sessionId: string): Promise<SessionFiles | null>;
  /**
   * What lies in some folders of the session's project, each named from its folder on; the
   * empty path is the folder itself. `null` if Tower has no such session.
   */
  loadProjectTree(
    sessionId: string,
    paths: string[],
    withIgnored: boolean,
  ): Promise<ProjectTree | null>;
  /**
   * Looks for files of the session's project by name; without a text those the session
   * touched. `null` if another search was started in the meantime.
   */
  findProjectFiles(
    sessionId: string,
    text: string,
    withIgnored: boolean,
  ): Promise<FoundFiles | null>;
  /** Looks for a text in the files of the session's project, else like `findProjectFiles`. */
  findProjectText(
    sessionId: string,
    text: string,
    withIgnored: boolean,
  ): Promise<FoundLines | null>;
  /** Ends the search through the files of a project that runs. */
  cancelProjectSearch(): Promise<void>;
  /**
   * What a session and its subagents searched and fetched on the web, downloaded and made of
   * it. `null` if Tower has no such session.
   */
  loadSessionSources(sessionId: string): Promise<SessionSources | null>;
  /** What Claude got from a search or fetch, or `null` if there is no such call. */
  loadReceivedFromWeb(sessionId: string, toolId: string): Promise<string | null>;
  /** Opens the folder a file of the sources lies in. Says whether that worked. */
  openSourceFolder(sessionId: string, path: string): Promise<boolean>;
  /** Opens a terminal of the desktop in the folder of a project. `false` if it cannot. */
  openProjectTerminal(path: string): Promise<boolean>;
  /**
   * Asks where to save a copy of a file of the sources and writes it there. `false` if the
   * user cancels, `null` if it could not be written.
   */
  saveSourceCopy(sessionId: string, path: string): Promise<boolean | null>;
  /** Asks where to save a diagram as SVG, proposing a name, and writes it. `false` if cancelled, `null` if it failed. */
  saveDiagram(svg: string, name: string): Promise<boolean | null>;
  /** Like `saveDiagram`, for the diagram as a PNG. */
  saveDiagramPicture(png: Blob, name: string): Promise<boolean | null>;
  /**
   * What each open session of a project folder has been doing: when it was last active and
   * how many files it changed.
   */
  loadSessionActivity(projectPath: string): Promise<SessionActivity[]>;
  /** Where every open session was left, the one active last first. */
  loadRecentSessions(): Promise<RecentSession[]>;
  /** How a file of a session differs from the last commit, or `null` if Git cannot say. */
  loadFileDiff(sessionId: string, path: string, sinceBranch: boolean): Promise<FileDiff | null>;
  /**
   * Puts a file of a session back to the state of the last commit. What the file held is
   * lost. Rejects with a `DiscardError`, e.g. while Claude is working in the session.
   */
  discardFileChange(sessionId: string, path: string): Promise<void>;
  /** The sessions that wrote to files another session in the same folder wrote to as well. */
  loadFileConflicts(): Promise<SessionConflict[]>;
  /** Sends a message to the session. Rejects with a `SessionError`. */
  sendMessage(sessionId: string, text: string): Promise<void>;
  /**
   * Sends a message as the composer put it together: with images (then the text can be
   * blank), or with a large pasted text, for which the conversation shows a placeholder.
   * Rejects with a `SendError`.
   */
  sendComposedMessage(sessionId: string, message: Outgoing): Promise<void>;
  /**
   * Resolves if an image of this kind and size can be added to a message that already has
   * `already` images. Rejects with an `AttachmentError`.
   */
  checkImage(mediaType: string, bytes: number, already: number): Promise<void>;
  /**
   * The text that mentions the files in a message to a session of the project: `@path` each,
   * relative to the project folder where the file lies in it.
   */
  mentionFiles(projectPath: string, paths: string[]): Promise<string>;
  /** Opens the microphone for a dictation. Rejects with a `DictationError`. */
  startDictation(): Promise<void>;
  /**
   * Closes the microphone and answers what was said, once it is recognized. Rejects with a
   * `DictationError`.
   */
  stopDictation(heldMilliseconds: number): Promise<Dictated>;
  /** Gives up the dictation that is under way, if there is one. */
  cancelDictation(): Promise<void>;
  /** Calls `listener` when the microphone of a dictation gives sound. */
  onDictationListening(listener: () => void): void;
  /** Calls `listener` with how loud the microphone is, from 0 to 1. */
  onDictationLevel(listener: (level: number) => void): void;
  /** Calls `listener` when the recording is as long as it can get. */
  onDictationFull(listener: () => void): void;
  /** What dictation has and what it lacks. Rejects with a `DictationError`. */
  loadDictationSetup(): Promise<DictationSetup>;
  /**
   * Loads a speech model from the net and recognizes with it from then on. Takes minutes;
   * rejects with a `ModelError`.
   */
  loadSpeechModel(model: SpeechModel): Promise<void>;
  /** Stops loading the speech model, if it is under way. */
  cancelSpeechModel(): Promise<void>;
  /** Recognizes with this model from now on. Rejects if that cannot be stored. */
  chooseSpeechModel(model: SpeechModel): Promise<void>;
  /** Removes a speech model. Rejects with a `ModelError`. */
  removeSpeechModel(model: SpeechModel): Promise<void>;
  /** Calls `listener` with how far the model is loaded, in percent. At 100 it is checked. */
  onSpeechModelProgress(listener: (percent: number) => void): void;
  /** Every language server Tower knows, with what the user set (spec 0035). */
  languageServers(): Promise<LanguageServerState[]>;
  /**
   * Switches a language server on, loading its program first if it is not there. Rejects
   * with an `InstallError`.
   */
  enableLanguageServer(kind: LanguageServerKind): Promise<LanguageServerState[]>;
  /** Switches a language server off; its program stays. Rejects with an `InstallError`. */
  disableLanguageServer(kind: LanguageServerKind): Promise<LanguageServerState[]>;
  /**
   * Puts the program a language server needs on the computer, e.g. cargo for rust-analyzer
   * (spec 0036, R6). The progress comes like loading; at 100 the installer runs. Rejects with
   * an `InstallError`.
   */
  installMissingProgram(kind: LanguageServerKind): Promise<LanguageServerState[]>;
  /** Stops loading the program of a language server or its installer, if it is under way. */
  cancelLanguageServer(): Promise<void>;
  /** Removes the program of a language server and switches it off. */
  removeLanguageServer(kind: LanguageServerKind): Promise<LanguageServerState[]>;
  /** Calls `listener` with how far a program is loaded, in percent. At 100 it is checked. */
  onLanguageServerProgress(listener: (percent: number) => void): void;
  /**
   * The colours of the names in a file of a project from its language server, or `null`
   * where highlight.js colours alone (spec 0035, F1).
   */
  codeTokens(path: string): Promise<CodeToken[] | null>;
  /** Where the name at a place of a file is defined; lines and columns count from 0. */
  codeDefinitions(path: string, line: number, column: number): Promise<CodePlace[]>;
  /** Sets how long after the last dictation the model leaves the memory. Rejects if it cannot
   * be stored. */
  setDictationRelease(release: Release): Promise<void>;
  /** Sets the language the user speaks when dictating. Rejects if it could not be stored. */
  setDictationLanguage(language: Locale): Promise<void>;
  /** The answers the user kept, the one kept last first. */
  listFavorites(): Promise<Favorite[]>;
  /** Keeps an answer of a session. Answers all favorites; rejects with a `FavoriteError`. */
  addFavorite(sessionId: string, text: string): Promise<Favorite[]>;
  /** Removes an answer. Answers those that are left; rejects with a `FavoriteError`. */
  removeFavorite(sessionId: string, text: string): Promise<Favorite[]>;
  /** Rejects with a `FavoriteError` if the session of a favorite cannot be shown. */
  checkFavorite(projectPath: string, account: string, sessionId: string): Promise<void>;
  /** The user's templates for messages, in the order they were added. */
  listTemplates(): Promise<Template[]>;
  /** Keeps the text under the name. Answers all templates; rejects with a `TemplateError`. */
  addTemplate(name: string, text: string): Promise<Template[]>;
  /** Renames a template. Answers all templates; rejects with a `TemplateError`. */
  renameTemplate(name: string, newName: string): Promise<Template[]>;
  /** Removes a template. Answers those that are left; rejects with a `TemplateError`. */
  removeTemplate(name: string): Promise<Template[]>;
  /**
   * Opens a file in the editor (spec 0044). A relative path is taken from the folder. How the
   * file stands from then on is told with `onEditedFileChanged`.
   */
  openForEditing(path: string, folder: string | null): Promise<OpenedFile>;
  /**
   * The user typed: `text` is all of the file now, typed on the text with this `generation`.
   * `revision` counts on with each change.
   */
  editFile(path: string, generation: number, revision: number, text: string): Promise<void>;
  /** Saves a file of the editor now instead of in a moment. */
  saveEditedFile(path: string): Promise<void>;
  /** The editor of the file is closed; it is saved before. */
  closeEditedFile(path: string): Promise<void>;
  /** Both texts of a conflict brought together. `null` if there is another one by now, or none. */
  loadEditConflict(path: string, number: number): Promise<MergePart[] | null>;
  /** The user decided a conflict. Throws an `EditDecisionError` if that does not count. */
  decideEditConflict(path: string, number: number, decision: EditDecision): Promise<void>;
  /** Takes the last decision back. Throws an `EditDecisionError` if that is over. */
  takeBackEditDecision(path: string): Promise<void>;
  /** What could stand at a place of a file, whose text is `text`, saved or not. */
  codeCompletions(
    path: string,
    text: string,
    line: number,
    column: number,
  ): Promise<CodeCompletions>;
  /** More about a completion, named by its `raw`. */
  codeCompletionInfo(path: string, raw: string): Promise<CodeCompletionInfo>;
  /** What is wrong in a file, whose text is `text`, saved or not; `null` if nobody can say. */
  codeProblems(path: string, text: string): Promise<CodeProblem[] | null>;
  /** Whether a language server can say something about a file, and why not. */
  codeSupport(path: string): Promise<CodeSupport>;
  /** The name at a place, if it can be renamed. Rejects with a `RenameError`. */
  codeName(path: string, text: string, line: number, column: number): Promise<CodeName | null>;
  /** What another name changes in all files. Writes nothing. Rejects with a `RenameError`. */
  previewRename(
    path: string,
    line: number,
    column: number,
    newName: string,
  ): Promise<RenamePreview>;
  /** Carries out the rename that was looked at last. Rejects with a `RenameError`. */
  renameCode(plan: number): Promise<void>;
  /** Undoes the last rename. Rejects with a `RenameError`. */
  undoRename(): Promise<void>;
  /** Calls `listener` with how a file of the editor stands, each time that changes. */
  onEditedFileChanged(listener: (file: EditedFile) => void): void;
  /** Calls `listener` when files are dragged over the window, leave it or are dropped on it. */
  onFilesDragged(listener: (drag: FileDrag) => void): void;
  /** Answers a request for a permission. Rejects with a `SessionError`. */
  decidePermission(sessionId: string, requestId: string, allow: boolean): Promise<void>;
  /** Answers Claude's questions: per question what the user picked, in their order. */
  answerQuestions(sessionId: string, requestId: string, picked: string[][]): Promise<void>;
  /** Closes the session. Rejects with `atWork` if Claude is working in it, unless `evenAtWork`. */
  closeSession(sessionId: string, evenAtWork: boolean): Promise<void>;
  /** Quits Tower, also if sessions are at work. */
  quit(): Promise<void>;
  /** Lets the user move the window; called when the mouse goes down on the title bar. */
  startWindowDrag(): void;
  minimizeWindow(): void;
  /** Makes the window as large as the screen, or as it was before. */
  toggleMaximizeWindow(): void;
  /** Asks to close the window. If sessions are at work, the user is asked first. */
  closeWindow(): void;
  /** Shows all the window holds larger; 1 is the size the UI is drawn for. */
  setWindowZoom(factor: number): void;
  /** Calls `listener` with the id of each session that was closed. */
  onSessionClosed(listener: (sessionId: string) => void): void;
  /**
   * Calls `listener` when a session goes on under a new id (`/clear`), with the id it had
   * before. The session stays where it was.
   */
  onSessionRenewed(listener: (formerId: string, session: Session) => void): void;
  /** Calls `listener` when the user wants to quit while `atWork` sessions are at work. */
  onQuitRequested(listener: (atWork: number) => void): void;
  /** Calls `listener` whenever a session is opened or changes, for as long as Tower runs. */
  onSessionChanged(listener: (session: Session) => void): void;
  /** Calls `listener` whenever Claude Code says how much of an account's limits is used. */
  onUsageChanged(listener: (usage: AccountUsage) => void): void;
  /**
   * Watches the project folder of the session and these folders of its tree (each named from
   * the project folder on), and nothing else. Without a session nothing is watched any more.
   */
  watchProjectFolders(sessionId: string | null, paths: string[]): Promise<void>;
  /** Something changed in a folder that is watched. */
  onProjectFilesChanged(listener: () => void): void;
  /** Calls `listener` whenever a part of a conversation changes. */
  onConversationChanged(listener: (change: ConversationChange) => void): void;
}

const tauriBridge: Bridge = {
  loadAppShell: () => commands.loadAppShell(),
  listProjects: () => commands.listProjects(),
  chooseFolder: () => commands.chooseFolder(),
  addProject: (path) => commands.addProject(path),
  moveProject: async (path, position) => {
    await commands.moveProject(path, position);
  },
  removeProject: async (path) => {
    await commands.removeProject(path);
  },
  listAccounts: () => commands.listAccounts(),
  addAccount: (name, path) => commands.addAccount(name, path),
  removeAccount: async (name) => {
    await commands.removeAccount(name);
  },
  listForgeLogins: () => commands.listForgeLogins(),
  mergeRequestHomes: () => commands.mergeRequestHomes(),
  forgeSignIn: (host) => commands.forgeSignIn(host),
  forgeSignInWithToken: (host, token) => commands.forgeSignInWithToken(host, token),
  forgeSignOut: (host) => commands.forgeSignOut(host),
  openForgeTokenPage: async (host) => {
    await commands.openForgeTokenPage(host);
  },
  mergeRequestBadge: (projectPath) => commands.mergeRequestBadge(projectPath),
  mergeRequests: (projectPath, filter, text) => commands.mergeRequests(projectPath, filter, text),
  fetchMergeRequests: (projectPath, withCommits) =>
    commands.fetchMergeRequests(projectPath, withCommits),
  mergeRequestReview: (projectPath, number) => commands.mergeRequestReview(projectPath, number),
  mergeRequestDiff: (projectPath, base, head, path, oldPath, ignoreBlanks, reviewed) =>
    commands.mergeRequestDiff(projectPath, base, head, path, oldPath, ignoreBlanks, reviewed),
  mergeRequestCommit: (projectPath, id) => commands.mergeRequestCommit(projectPath, id),
  mergeRequestMarks: (projectPath) => commands.mergeRequestMarks(projectPath),
  setReviewFileSeen: (projectPath, number, path, seen) =>
    commands.setReviewFileSeen(projectPath, number, path, seen),
  saveDraftComment: (projectPath, number, comment) =>
    commands.saveDraftComment(projectPath, number, comment),
  deleteDraftComment: (projectPath, number, id) =>
    commands.deleteDraftComment(projectPath, number, id),
  sendDraft: (projectPath, number) => commands.sendDraft(projectPath, number),
  sendComment: (projectPath, number, comment) => commands.sendComment(projectPath, number, comment),
  replyToDiscussion: (projectPath, number, discussion, body) =>
    commands.replyToDiscussion(projectPath, number, discussion, body),
  resolveDiscussion: (projectPath, number, discussion, resolved) =>
    commands.resolveDiscussion(projectPath, number, discussion, resolved),
  mergeRequestMembers: (projectPath, search) => commands.mergeRequestMembers(projectPath, search),
  setMergeRequestReviewers: (projectPath, number, reviewers) =>
    commands.setMergeRequestReviewers(projectPath, number, reviewers),
  approveMergeRequest: (projectPath, number, comment, resolve, withDraft) =>
    commands.approveMergeRequest(projectPath, number, comment, resolve, withDraft),
  unapproveMergeRequest: (projectPath, number) =>
    commands.unapproveMergeRequest(projectPath, number),
  jiraAddress: () => commands.jiraAddress(),
  setJiraAddress: async (address) => {
    await commands.setJiraAddress(address);
  },
  listResumableSessions: (projectPath, account) =>
    commands.listResumableSessions(projectPath, account ?? null),
  listSessions: () => commands.listSessions(),
  startFreshSession: (projectPath, account, model) =>
    commands.startFreshSession(projectPath, account ?? null, model ?? null),
  resumeSession: (projectPath, sessionId, title, account) =>
    commands.resumeSession(projectPath, account ?? null, sessionId, title),
  renameSession: (sessionId, name) => commands.renameSession(sessionId, name),
  pinSession: (sessionId, pinned) => commands.pinSession(sessionId, pinned),
  muteSession: (sessionId, muted) => commands.muteSession(sessionId, muted),
  openTerminal: (sessionId, command, rows, columns) =>
    commands.openTerminal(sessionId, command, rows, columns),
  writeTerminal: async (sessionId, input) => {
    await commands.writeTerminal(sessionId, input);
  },
  resizeTerminal: async (sessionId, rows, columns) => {
    await commands.resizeTerminal(sessionId, rows, columns);
  },
  closeTerminal: (sessionId) => commands.closeTerminal(sessionId),
  onTerminalOutput: (listener) => {
    void listen<{ sessionId: string; bytes: number[] }>('terminal-output', (event) =>
      listener(event.payload.sessionId, new Uint8Array(event.payload.bytes)),
    );
  },
  loadConversation: (sessionId) => commands.loadConversation(sessionId),
  loadSlashCommands: (sessionId) => commands.loadSlashCommands(sessionId),
  runTowerCommand: (name) => commands.runTowerCommand(name),
  loadGameState: () => commands.loadGameState(),
  keepGameState: async (state) => {
    await commands.keepGameState(state);
  },
  loadToolCall: (sessionId, toolId) => commands.loadToolCall(sessionId, toolId),
  loadWorkflowSteps: (sessionId, toolId, agentId) =>
    commands.loadWorkflowSteps(sessionId, toolId, agentId),
  loadToolPicture: (sessionId, toolId) => commands.loadToolPicture(sessionId, toolId),
  loadMessageImage: (sessionId, imageId) => commands.loadMessageImage(sessionId, imageId),
  loadUsage: () => commands.loadUsage(),
  refreshUsage: (account) => commands.refreshUsage(account),
  sessionContext: (sessionId) => commands.sessionContext(sessionId),
  loadMemory: () => commands.loadMemory(),
  loadFile: (path, projectPath) => commands.loadFile(path, projectPath),
  loadFileImage: (path, documentPath) => commands.loadFileImage(path, documentPath),
  loadPdf: (path) => commands.loadPdf(path),
  loadAudio: (path, projectPath) => commands.loadAudio(path, projectPath),
  viewPdfFile: (path, index, name) => commands.viewPdfFile(path, index, name),
  openPdfFile: async (path, index, name) => {
    await commands.openPdfFile(path, index, name);
  },
  savePdfFile: (path, index, name) => commands.savePdfFile(path, index, name),
  savePdfFiles: (path, folder, existing) => commands.savePdfFiles(path, folder, existing),
  savePdf: (path) => commands.savePdf(path),
  openLink: (address) => commands.openLink(address),
  openPage: (path) => commands.openPage(path),
  findTextDocuments: (folder, names) => commands.findTextDocuments(folder, names),
  checkForUpdate: () => commands.checkForUpdate(),
  checkPluginUpdates: () => commands.checkPluginUpdates(),
  hookTools: () => commands.hookTools(),
  setHookToolRepository: async (tool, repository) => {
    await commands.setHookToolRepository(tool, repository);
  },
  checkClaudeUpdate: () => commands.checkClaudeUpdate(),
  updateClaudeCode: () => commands.updateClaudeCode(),
  loadLinkSetup: () => commands.linkSetup(),
  setLinks: async (settings) => {
    await commands.setLinks(settings);
  },
  loadSessionTimeline: (sessionId) => commands.loadSessionTimeline(sessionId),
  loadProjectTimeline: (projectPath) => commands.loadProjectTimeline(projectPath),
  loadGlobalTimeline: () => commands.loadGlobalTimeline(),
  searchSessions: (text, withTools) => commands.searchSessions(text, withTools),
  stopTurn: async (sessionId) => {
    await commands.stopTurn(sessionId);
  },
  stopTask: async (sessionId, taskId) => {
    await commands.stopTask(sessionId, taskId);
  },
  forgetTask: async (sessionId, taskId) => {
    await commands.forgetTask(sessionId, taskId);
  },
  withdrawQueued: async (sessionId, index, shown) => {
    await commands.withdrawQueued(sessionId, index, shown);
  },
  moveQueued: async (sessionId, index, shown, to) => {
    await commands.moveQueued(sessionId, index, shown, to);
  },
  editQueued: (sessionId, index, shown) => commands.editQueued(sessionId, index, shown),
  saveQueued: async (sessionId, message) => {
    await commands.saveQueued(sessionId, message);
  },
  leaveQueued: async (sessionId) => {
    await commands.leaveQueued(sessionId);
  },
  setPermissionMode: (sessionId, mode) => commands.setPermissionMode(sessionId, mode),
  nextPermissionMode: (sessionId) => commands.nextPermissionMode(sessionId),
  listStashes: (projectPath) => commands.listStashes(projectPath),
  loadStash: (projectPath, index) => commands.loadStash(projectPath, index),
  gitRefs: (projectPath) => commands.gitRefs(projectPath),
  gitDistance: (projectPath) => commands.gitDistance(projectPath),
  gitFetch: (projectPath) => commands.gitFetch(projectPath),
  gitPull: (projectPath, branch) => commands.gitPull(projectPath, branch),
  gitCheckout: (projectPath, id) => commands.gitCheckout(projectPath, id),
  gitPushPreview: (projectPath, branch, remote) =>
    commands.gitPushPreview(projectPath, branch, remote),
  gitPush: (projectPath, branch, remote, commit) =>
    commands.gitPush(projectPath, branch, remote, commit),
  gitCancel: async (projectPath) => {
    await commands.gitCancel(projectPath);
  },
  gitLogPage: (projectPath, filter, skip, count, open) =>
    commands.gitLogPage(projectPath, filter, skip, count, open),
  gitAuthors: (projectPath) => commands.gitAuthors(projectPath),
  gitPaths: (projectPath, text) => commands.gitPaths(projectPath, text),
  gitCommit: (projectPath, id) => commands.gitCommit(projectPath, id),
  gitRange: (projectPath, oldest, newest) => commands.gitRange(projectPath, oldest, newest),
  gitCommitDiff: (projectPath, root, oldest, newest, path, before) =>
    commands.gitCommitDiff(projectPath, root, oldest, newest, path, before),
  loadSessionFiles: (sessionId) => commands.loadSessionFiles(sessionId),
  loadProjectTree: (sessionId, paths, withIgnored) =>
    commands.loadProjectTree(sessionId, paths, withIgnored),
  findProjectFiles: (sessionId, text, withIgnored) =>
    commands.findProjectFiles(sessionId, text, withIgnored),
  findProjectText: (sessionId, text, withIgnored) =>
    commands.findProjectText(sessionId, text, withIgnored),
  cancelProjectSearch: async () => {
    await commands.cancelProjectSearch();
  },
  loadSessionSources: (sessionId) => commands.loadSessionSources(sessionId),
  loadReceivedFromWeb: (sessionId, toolId) => commands.loadReceivedFromWeb(sessionId, toolId),
  openSourceFolder: (sessionId, path) => commands.openSourceFolder(sessionId, path),
  openProjectTerminal: (path) => commands.openProjectTerminal(path),
  saveSourceCopy: (sessionId, path) => commands.saveSourceCopy(sessionId, path),
  saveDiagram: (svg, name) => commands.saveDiagram(svg, name),
  saveDiagramPicture: async (png, name) =>
    commands.saveDiagramPicture(Array.from(new Uint8Array(await png.arrayBuffer())), name),
  loadFileDiff: (sessionId, path, sinceBranch) =>
    commands.loadFileDiff(sessionId, path, sinceBranch),
  loadSessionActivity: (projectPath) => commands.loadSessionActivity(projectPath),
  loadRecentSessions: () => commands.loadRecentSessions(),
  discardFileChange: async (sessionId, path) => {
    await commands.discardFileChange(sessionId, path);
  },
  loadFileConflicts: () => commands.loadFileConflicts(),
  sendMessage: async (sessionId, text) => {
    await commands.sendMessage(sessionId, text);
  },
  sendComposedMessage: async (sessionId, message) => {
    await commands.sendComposedMessage(sessionId, message);
  },
  checkImage: async (mediaType, bytes, already) => {
    await commands.checkImage(mediaType, bytes, already);
  },
  mentionFiles: (projectPath, paths) => commands.mentionFiles(projectPath, paths),
  startDictation: async () => {
    await commands.startDictation();
  },
  stopDictation: (heldMilliseconds) => commands.stopDictation(heldMilliseconds),
  cancelDictation: () => commands.cancelDictation(),
  onDictationListening: (listener) => {
    void listen('dictation-listening', () => listener());
  },
  onDictationLevel: (listener) => {
    void listen<number>('dictation-level', (event) => listener(event.payload));
  },
  onDictationFull: (listener) => {
    void listen('dictation-full', () => listener());
  },
  loadDictationSetup: () => commands.loadDictationSetup(),
  loadSpeechModel: async (model) => {
    await commands.loadSpeechModel(model);
  },
  cancelSpeechModel: () => commands.cancelSpeechModel(),
  chooseSpeechModel: async (model) => {
    await commands.chooseSpeechModel(model);
  },
  removeSpeechModel: async (model) => {
    await commands.removeSpeechModel(model);
  },
  onSpeechModelProgress: (listener) => {
    void listen<number>('dictation-model-progress', (event) => listener(event.payload));
  },
  setDictationLanguage: async (language) => {
    await commands.setDictationLanguage(language);
  },
  languageServers: () => commands.languageServers(),
  enableLanguageServer: (kind) => commands.enableLanguageServer(kind),
  disableLanguageServer: (kind) => commands.disableLanguageServer(kind),
  installMissingProgram: (kind) => commands.installMissingProgram(kind),
  cancelLanguageServer: () => commands.cancelLanguageServer(),
  removeLanguageServer: (kind) => commands.removeLanguageServer(kind),
  onLanguageServerProgress: (listener) => {
    void listen<number>('language-server-progress', (event) => listener(event.payload));
  },
  codeTokens: (path) => commands.codeTokens(path),
  codeDefinitions: (path, line, column) => commands.codeDefinitions(path, line, column),
  setDictationRelease: async (release) => {
    await commands.setDictationRelease(release);
  },
  listFavorites: () => commands.listFavorites(),
  addFavorite: (sessionId, text) => commands.addFavorite(sessionId, text),
  removeFavorite: (sessionId, text) => commands.removeFavorite(sessionId, text),
  checkFavorite: async (projectPath, account, sessionId) => {
    await commands.checkFavorite(projectPath, account, sessionId);
  },
  listTemplates: () => commands.listTemplates(),
  addTemplate: (name, text) => commands.addTemplate(name, text),
  renameTemplate: (name, newName) => commands.renameTemplate(name, newName),
  removeTemplate: (name) => commands.removeTemplate(name),
  // The window tells where dropped files lie; the browser's own drop event does not. Tauri
  // sends these events to every listener of the window.
  onFilesDragged: (listener) => {
    void listen(TauriEvent.DRAG_ENTER, () => listener({ kind: 'enter' }));
    void listen(TauriEvent.DRAG_LEAVE, () => listener({ kind: 'leave' }));
    void listen<{ paths: string[] }>(TauriEvent.DRAG_DROP, (event) =>
      listener({ kind: 'drop', paths: event.payload.paths }),
    );
  },
  decidePermission: async (sessionId, requestId, allow) => {
    await commands.decidePermission(sessionId, requestId, allow);
  },
  answerQuestions: async (sessionId, requestId, picked) => {
    await commands.answerQuestions(sessionId, requestId, picked);
  },
  closeSession: async (sessionId, evenAtWork) => {
    await commands.closeSession(sessionId, evenAtWork);
  },
  quit: async () => {
    await commands.quit();
  },
  startWindowDrag: () => void commands.windowStartDrag(),
  minimizeWindow: () => void commands.windowMinimize(),
  toggleMaximizeWindow: () => void commands.windowToggleMaximize(),
  closeWindow: () => void commands.windowClose(),
  setWindowZoom: (factor) => void commands.windowSetZoom(factor),
  onSessionClosed: (listener) => {
    void listen<string>('session-closed', (event) => listener(event.payload));
  },
  onSessionRenewed: (listener) => {
    void listen<{ formerId: string; session: Session }>('session-renewed', (event) =>
      listener(event.payload.formerId, event.payload.session),
    );
  },
  onQuitRequested: (listener) => {
    void listen<number>('quit-requested', (event) => listener(event.payload));
  },
  // The event names are defined in crates/tower-app/src/events.rs.
  onSessionChanged: (listener) => {
    void listen<Session>('session-changed', (event) => listener(event.payload));
  },
  onUsageChanged: (listener) => {
    void listen<AccountUsage>('usage-changed', (event) => listener(event.payload));
  },
  watchProjectFolders: async (sessionId, paths) => {
    await commands.watchProjectFolders(sessionId, paths);
  },
  openForEditing: (path, folder) => commands.openForEditing(folder, path),
  editFile: async (path, generation, revision, text) => {
    await commands.editFile(path, generation, revision, text);
  },
  saveEditedFile: async (path) => {
    await commands.saveEditedFile(path);
  },
  closeEditedFile: async (path) => {
    await commands.closeEditedFile(path);
  },
  loadEditConflict: (path, number) => commands.loadEditConflict(path, number),
  decideEditConflict: async (path, number, decision) => {
    await commands.decideEditConflict(path, number, decision);
  },
  takeBackEditDecision: async (path) => {
    await commands.takeBackEditDecision(path);
  },
  codeCompletions: (path, text, line, column) => commands.codeCompletions(path, text, line, column),
  codeCompletionInfo: (path, raw) => commands.codeCompletionInfo(path, raw),
  codeProblems: (path, text) => commands.codeProblems(path, text),
  codeSupport: (path) => commands.codeSupport(path),
  codeName: (path, text, line, column) => commands.codeName(path, text, line, column),
  previewRename: (path, line, column, newName) =>
    commands.previewRename(path, line, column, newName),
  renameCode: async (plan) => {
    await commands.renameCode(plan);
  },
  undoRename: async () => {
    await commands.undoRename();
  },
  onEditedFileChanged: (listener) => {
    void listen<EditedFile>('edited-file-changed', (event) => listener(event.payload));
  },
  onProjectFilesChanged: (listener) => {
    void listen('project-files-changed', () => listener());
  },
  onConversationChanged: (listener) => {
    void listen<ConversationChange>('conversation-changed', (event) => listener(event.payload));
  },
};

/** Whether this is Tower's own window, with the core behind it. */
export function insideTauri(): boolean {
  return '__TAURI_INTERNALS__' in window;
}

/** The bridge to the core, or to example data outside the Tauri window. */
export function createBridge(): Bridge {
  if (insideTauri()) {
    return tauriBridge;
  }

  // For screenshots: `?example=empty` starts without projects, `?folder=…` is what the folder
  // dialog "picks", `?update=available` finds a newer Tower, `?claude=available` a newer
  // Claude Code, `?plugins=checking` never ends the check of the plugins.
  const query = new URLSearchParams(window.location.search);
  return createExampleBridge({
    empty: query.get('example') === 'empty',
    folder: query.get('folder') ?? undefined,
    update: query.get('update') === 'available',
    claudeUpdate: query.get('claude') === 'available',
    pluginsChecking: query.get('plugins') === 'checking',
  });
}
