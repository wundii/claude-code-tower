<script lang="ts">
  // The window's frame: header, the side bar with the projects on the left, the console of
  // the selected session on the right, footer. The line between side bar and console can be
  // dragged.
  import type { AppShell, Project, Session, TextKey, WindowFrame } from './lib/bridge';
  import Console from './lib/Console.svelte';
  import Badge from './lib/Badge.svelte';
  import Button from './lib/Button.svelte';
  import TextField from './lib/TextField.svelte';
  import type { FileConflictsState } from './lib/fileConflicts.svelte';
  import FileViewer from './lib/FileViewer.svelte';
  import { findMergeRequest, provideMergeRequestLinks } from './lib/mergeRequestLinks';
  import { provideCodeJump } from './lib/codeJump';
  import { provideDiagramSave, type SaveDiagram } from './lib/diagramSave';
  import type { AudioFile } from './lib/bridge';
  import { provideSounds } from './lib/sounds';
  import type { SoundDesk } from './lib/soundPlayer.svelte';
  import GitLog from './lib/GitLog.svelte';
  import MergeRequests from './lib/MergeRequests.svelte';
  import type { MergeRequestsState } from './lib/mergeRequests.svelte';
  import GitOutputDialog from './lib/GitOutputDialog.svelte';
  import GitPushDialog from './lib/GitPushDialog.svelte';
  import type { BranchFavoritesState } from './lib/branchFavorites.svelte';
  import type { GitRemoteState } from './lib/gitRemote.svelte';
  import type { GitLogState } from './lib/gitLog.svelte';
  import type { GitLogWidths } from './lib/gitLogWidths.svelte';
  import FavoritesDialog from './lib/FavoritesDialog.svelte';
  import FavoritesList from './lib/FavoritesList.svelte';
  import { claudeInGame } from './lib/claudeInGame';
  import GameDialog from './lib/GameDialog.svelte';
  import type { GameState } from './lib/game.svelte';
  import type { FavoritesState } from './lib/favorites.svelte';
  import GlobalSearchDialog from './lib/GlobalSearchDialog.svelte';
  import ProjectSearchDialog from './lib/ProjectSearchDialog.svelte';
  import type { ProjectSearchState } from './lib/projectSearch.svelte';
  import type { GlobalSearchState } from './lib/globalSearch.svelte';
  import SessionSearchBar from './lib/SessionSearchBar.svelte';
  import type { SessionSearchState } from './lib/sessionSearch.svelte';
  import type { FileViewState } from './lib/fileView.svelte';
  import FileEditor from './lib/editor/FileEditor.svelte';
  import type { FileEditorState } from './lib/editor/fileEditor.svelte';
  import type { MemoryState } from './lib/memory.svelte';
  import type { UpdateState } from './lib/update.svelte';
  import type { ClaudeUpdateState } from './lib/claudeUpdate.svelte';
  import { provideDocumentLinks, type DocumentFinder } from './lib/documentLinks';
  import { openPage } from './lib/links';
  import type { PluginUpdatesState } from './lib/pluginUpdates.svelte';
  import UpdateNotice from './lib/UpdateNotice.svelte';
  import { MOTION_MEDIUM, slideFromRight, slideSideways } from './lib/motion';
  import { createTranslate } from './lib/i18n';
  import ConfirmDialog from './lib/ConfirmDialog.svelte';
  import NameSessionDialog from './lib/NameSessionDialog.svelte';
  import NewSessionDialog from './lib/NewSessionDialog.svelte';
  import type { NewSessionState } from './lib/newSession.svelte';
  import PopupMenu from './lib/PopupMenu.svelte';
  import ProjectList from './lib/ProjectList.svelte';
  import type { SessionsState } from './lib/sessions.svelte';
  import type { DictationState } from './lib/dictation.svelte';
  import type { TerminalsState } from './lib/terminals.svelte';
  import type { SessionFilesState } from './lib/sessionFiles.svelte';
  import type { SessionSourcesState } from './lib/sessionSources.svelte';
  import SessionSourcesView from './lib/SessionSourcesView.svelte';
  import { filterProjects, isFiltering } from './lib/projectFilter';
  import SidebarFilterField from './lib/SidebarFilterField.svelte';
  import SidebarRail from './lib/SidebarRail.svelte';
  import { provideDialogLayout } from './lib/dialogLayout.svelte';
  import { KEEPS_NOTHING, type Kept } from './lib/kept';
  import { bashChangesSwitch, KeptSwitch } from './lib/keptSwitch.svelte';
  import { tick, untrack } from 'svelte';
  import { departures } from './lib/departures';
  import type { RecentSessionsState } from './lib/recentSessions.svelte';
  import { startNews } from './lib/startNews';
  import StartPage from './lib/StartPage.svelte';
  import type { SessionState } from './lib/bridge';
  import Splitter from './lib/Splitter.svelte';
  import type { SettingsState } from './lib/settings.svelte';
  import SettingsDialog from './lib/SettingsDialog.svelte';
  import StashDialog from './lib/StashDialog.svelte';
  import type { StashesState } from './lib/stashes.svelte';
  import UsagePanel from './lib/UsagePanel.svelte';
  import WindowControls from './lib/WindowControls.svelte';
  import type { UsageState } from './lib/usage.svelte';
  import type { ProjectsState } from './lib/projects.svelte';
  import type { CollapsedProjectsState } from './lib/collapsedProjects.svelte';
  import type { TextSizeState } from './lib/textSize.svelte';
  import ProjectOverview from './lib/ProjectOverview.svelte';
  import type { ProjectOverviewState } from './lib/projectOverview.svelte';
  import TimelineDialog from './lib/TimelineDialog.svelte';
  import CommandsView from './lib/CommandsView.svelte';
  import SessionFilesView from './lib/SessionFilesView.svelte';
  import SessionTimelineView from './lib/SessionTimelineView.svelte';
  import type { ViewListWidthState } from './lib/viewListWidth.svelte';
  import { SESSION_VIEWS, type SessionView, type SessionViewState } from './lib/sessionView.svelte';
  import type { TimelineState } from './lib/timeline.svelte';
  import ToastStack from './lib/ToastStack.svelte';
  import type { ToastsState } from './lib/toasts.svelte';

  let {
    shell,
    projects,
    sessions,
    terminals,
    toasts,
    newSession,
    usage,
    stashes,
    timeline,
    sessionTimeline,
    views,
    viewListWidth,
    sessionFiles,
    projectSearch,
    sessionSources,
    conflicts,
    file,
    editor,
    gitLog,
    mergeRequests,
    gitRemote,
    branchFavorites,
    gitLogWidths,
    gitLogSplit = new KeptSwitch('git-log-split', false),
    memory,
    update,
    plugins,
    claudeUpdate,
    documents,
    search,
    globalSearch,
    favorites,
    game,
    overview,
    recentSessions,
    collapsedProjects,
    textSize,
    windowFrame,
    dictation,
    settings,
    bashChanges = bashChangesSwitch(),
    kept = KEEPS_NOTHING,
    saveDiagram,
    sounds,
  }: {
    shell: AppShell;
    projects: ProjectsState;
    sessions: SessionsState;
    terminals: TerminalsState;
    toasts: ToastsState;
    newSession: NewSessionState;
    usage: UsageState;
    stashes: StashesState;
    /** The timeline of a project or of all projects, in its dialog. */
    timeline: TimelineState;
    /** The timeline of the shown session, one of its views. */
    sessionTimeline: TimelineState;
    /** Which view of the shown session stands on the right. */
    views: SessionViewState;
    /** How wide the list of those views is. */
    viewListWidth: ViewListWidthState;
    sessionFiles: SessionFilesState;
    projectSearch: ProjectSearchState;
    /** What the shown session took from the web and made of it. */
    sessionSources: SessionSourcesState;
    conflicts: FileConflictsState;
    file: FileViewState;
    /** The editor over the conversation (spec 0045). */
    editor: FileEditorState;
    /** The branches and the history of a project. */
    gitLog: GitLogState;
    /** The merge requests of a project on GitLab or GitHub (spec 0027). */
    mergeRequests?: MergeRequestsState;
    /** Fetches, pulls and pushes in the log. */
    gitRemote: GitRemoteState;
    /** The branches marked as favorites. */
    branchFavorites?: BranchFavoritesState;
    gitLogWidths?: GitLogWidths;
    /** Whether a diff of the log stands side by side. */
    gitLogSplit?: KeptSwitch;
    memory: MemoryState;
    update: UpdateState;
    /** Whether the plugins of Claude Code are up to date, shown on the start page. */
    plugins: PluginUpdatesState;
    /** Whether there is a newer Claude Code, and its update, on the start page. */
    claudeUpdate: ClaudeUpdateState;
    /** Finds the pages and PDFs an answer names. Without it, their names stay plain. */
    documents?: DocumentFinder;
    /** The search in the conversation of the shown session. */
    search: SessionSearchState;
    /** The search over all sessions. */
    globalSearch: GlobalSearchState;
    /** The answers the user kept. */
    favorites: FavoritesState;
    game: GameState;
    /** What the overview of a project shows besides its sessions. */
    overview: ProjectOverviewState;
    /** Where the open sessions were left. */
    recentSessions: RecentSessionsState;
    /** Which projects of the side bar are collapsed. */
    collapsedProjects: CollapsedProjectsState;
    textSize: TextSizeState;
    windowFrame: WindowFrame;
    dictation?: DictationState;
    /** Everything that can be set, in its dialog. */
    settings: SettingsState;
    /** Whether the files a Bash command changed stand below its line. */
    bashChanges?: KeptSwitch;
    /** Where the UI keeps things of the display across restarts. */
    kept?: Kept;
    /** Saves a diagram of an answer as SVG or PNG; without it, diagrams can only be copied. */
    saveDiagram?: SaveDiagram;
    /** How the sounds an answer names are read, and what plays them. */
    sounds?: {
      load: (path: string, folder: string | null) => Promise<AudioFile>;
      desk: SoundDesk;
    };
  } = $props();

  /** The header is the window's title bar: the mouse moves the window, unless it is on
   *  something to click. */
  function onTitleBarDown(event: MouseEvent) {
    const onControl = (event.target as Element).closest('button, [role="menu"]') !== null;
    if (event.button === 0 && !onControl) windowFrame.startWindowDrag();
  }

  function onTitleBarDoubleClick(event: MouseEvent) {
    const onControl = (event.target as Element).closest('button, [role="menu"]') !== null;
    if (!onControl) windowFrame.toggleMaximizeWindow();
  }

  $effect(() => memory.watch());
  // Once, at the start: is there a newer Tower?
  $effect(() => void update.check());

  let updateShown = $state(false);

  /** The user wants to know whether there is a newer Tower: what is new opens by itself. */
  async function askForUpdate() {
    if (update.asking) return;

    const found = await update.ask();
    if (found === null) toasts.show('error', t('footer.update_unknown'));
    updateShown = found?.kind === 'available';
  }

  $effect(() => void plugins.check());
  // Once, at the start: is there a newer Claude Code?
  $effect(() => void claudeUpdate.check());

  const t = $derived(createTranslate(shell.texts));

  // What the start page reports (see `startNews`). What waits in the merge requests is asked
  // for every project once: the core answers from what it fetched last.
  $effect(() => {
    const paths = projects.list.map((project) => project.path);
    untrack(() => {
      for (const path of paths) void mergeRequests?.loadBadge(path).catch(() => {});
    });
  });
  const news = $derived(
    startNews({
      claude: claudeUpdate,
      plugins: plugins.found,
      accounts: usage.accounts,
      projects: projects.list,
      badges: mergeRequests?.badges ?? {},
      update: update.found,
      own: shell.version,
      locale: shell.locale,
      t,
    }),
  );

  // Where the sessions were left, for the board of the start page and the boarding pass of a
  // new session. Read again when a session comes or goes, and when the start page shows.
  $effect(() => {
    void sessions.list.map((session) => session.id).join();
    void (sessions.selected === null);
    untrack(() => void recentSessions.load());
  });
  /** The clock of the boards. It only runs while the start page or an overview is shown. */
  let now = $state(new Date());
  $effect(() => {
    if (sessions.selected) return;
    now = new Date();
    const ticking = setInterval(() => {
      // Only a new minute is something to show.
      if (new Date().getMinutes() !== now.getMinutes()) now = new Date();
    }, 1000);
    return () => clearInterval(ticking);
  });
  const flights = $derived(
    departures({
      recent: recentSessions.list,
      sessions: sessions.list,
      projects: projects.list,
      now,
      locale: shell.locale,
      t,
    }),
  );

  // A link in the conversation to a merge request Tower can review opens it, too (over the
  // place the log or a file takes, like a card of the log).
  provideMergeRequestLinks({
    find: (href) => (mergeRequests ? findMergeRequest(href, mergeRequests.homes) : null),
    open: ({ home, number }) => {
      gitLog.close();
      file.close();
      void mergeRequests?.openFromLog({ path: home.projectPath, name: home.projectName }, number);
    },
    label: ({ number }) => t('mr.link.open', { number: `${number}` }),
  });

  // A page, a PDF or a Markdown file an answer names opens from its name (spec 0042): the
  // page in the browser, the others in their viewer. A name without a root lies in the project of the session.
  untrack(() => {
    if (!documents) return;
    const finder = documents;
    provideDocumentLinks({
      find: (name) => finder.find(sessions.selected?.projectPath ?? null, name),
      open: (document) => {
        if (document.kind === 'page') openPage(document.path);
        else void file.open(document.path, sessions.selected?.projectPath ?? null);
      },
      label: (document) => {
        if (document.kind === 'page') return t('console.tool.browse');
        return t(document.kind === 'pdf' ? 'pdf.view' : 'console.picture.open');
      },
    });
  });

  // A diagram of an answer is saved where the user says.
  untrack(() => {
    if (saveDiagram) provideDiagramSave(saveDiagram);
  });

  // The sounds an answer names are played there (spec 0051). A path without a root lies in the
  // project of the session.
  untrack(() => {
    if (!sounds) return;
    const { load, desk } = sounds;
    provideSounds({
      load: (path) => load(path, sessions.selected?.projectPath ?? null),
      desk,
    });
  });

  // Strg+Klick on a name in a file shows its definition in the viewer (spec 0035).
  provideCodeJump({
    definitions: (path, line, column) => file.definitions(path, line, column),
    jump: (from, to, projectPath) => void file.jumpTo(from, to, projectPath),
  });

  const SIDEBAR_MIN = 200;
  const SIDEBAR_MAX = 620;
  untrack(() => provideDialogLayout(kept));

  /** The name the width of the side bar is kept under. */
  const SIDEBAR_WIDTH = 'sidebar-width';
  // Only what was kept at the start counts; later the user's hand sets the width.
  let sidebarWidth = $state(untrack(() => keptWidth()));

  function keptWidth(): number {
    const width = Number(kept.read(SIDEBAR_WIDTH));
    return width >= SIDEBAR_MIN && width <= SIDEBAR_MAX ? width : 320;
  }

  /** The name it is kept under whether the side bar is collapsed to a narrow rail. */
  const SIDEBAR_COLLAPSED = 'sidebar-collapsed';
  let collapsed = $state(untrack(() => kept.read(SIDEBAR_COLLAPSED) === 'yes'));

  /** What the side bar is narrowed to, wide or narrow. It is gone with the window. */
  let sidebarQuery = $state('');
  /** The line to filter stands in the head of the list instead of its heading. */
  let sidebarSearching = $state(false);

  /** Enter in the filter opens the first session it leaves, or the project without one. */
  function openFirstHit() {
    if (!isFiltering(sidebarQuery)) return;

    const untitled = t('sessions.untitled');
    const sessionsOf = (path: string) => sessions.ofProject(path);
    const first = filterProjects(projects.list, sessionsOf, sidebarQuery, untitled)[0];
    if (!first) return;

    projects.select(first.project.path);
    if (first.sessions[0]) void sessions.select(first.sessions[0].id);
    else sessions.deselect();
  }

  function collapse(now: boolean) {
    collapsed = now;
    kept.write(SIDEBAR_COLLAPSED, now ? 'yes' : 'no');
  }

  function resizeSidebar(width: number) {
    sidebarWidth = width;
    kept.write(SIDEBAR_WIDTH, `${width}`);
  }

  // The project the right side belongs to (spec 0017, A2): the one of the shown session, or
  // the one whose overview is shown.
  const selectedProject = $derived(
    projects.list.find((project) => project.path === projects.selectedPath) ?? null,
  );

  // Whether something waits to be pulled or pushed, asked when another project or branch is
  // shown and when the window gets the focus. After a session stopped working and after a
  // pull or push, `gitRemote` asks by itself.
  const measuredPath = $derived(selectedProject?.branch != null ? selectedProject.path : null);
  const measuredBranch = $derived(selectedProject?.branch ?? null);
  function measureRemote() {
    if (measuredPath !== null) void gitRemote.measure(measuredPath);
  }
  $effect(() => {
    void measuredBranch;
    measureRemote();
  });

  // The project follows the shown session, from wherever it was opened. When the session is
  // closed, the overview of its project takes its place.
  $effect(() => {
    const shown = sessions.selected;
    if (shown !== null) projects.select(shown.projectPath);
  });

  /** The project whose overview is shown: only while no session is. */
  const overviewProject = $derived(sessions.selected === null ? selectedProject : null);
  // The folder alone, so that the overview is read when another project is shown, and not
  // each time the projects are read anew.
  const overviewPath = $derived(overviewProject?.path ?? null);
  const overviewFolderMissing = $derived(overviewProject?.folderMissing ?? false);

  $effect(() => {
    void overview.show(
      overviewPath === null ? null : { path: overviewPath, folderMissing: overviewFolderMissing },
    );
  });

  const VIEW_TEXTS: Record<SessionView, TextKey> = {
    conversation: 'views.conversation',
    timeline: 'timeline.open',
    files: 'files.open',
    commands: 'views.commands',
    sources: 'sources.open',
    favorites: 'favorites.title',
  };

  /** The signs in the menu of Tower. */
  const MENU_ICONS = {
    add: 'M12.5 6.5V5a1 1 0 0 0-1-1H6.7L5.3 2.5H2.5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h4M10.5 8.5v4M8.5 10.5h4',
    search: 'M6 1.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4ZM9.2 9.2l3.3 3.3',
    timeline: 'M7 1.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM7 4v3l2 1.5',
    favorites: 'M7 1.5l1.7 3.5 3.8.5-2.8 2.7.7 3.8L7 10.2 3.6 12l.7-3.8L1.5 5.5 5.3 5Z',
    settings:
      'M7 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM7 5.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8ZM7 1.2V3M7 11v1.8M1.2 7H3M11 7h1.8M4.2 4.2 2.9 2.9M9.8 9.8l1.3 1.3M9.8 4.2l1.3-1.3M4.2 9.8l-1.3 1.3',
  };

  /** How long one view of a session takes to slide to the next. */
  const VIEW_SLIDE_MS = MOTION_MEDIUM;

  // A view slides in from the side its tab lies on, seen from the tab before, and the one
  // before leaves to the other side (spec 0019, R9). Set before the views are drawn anew.
  let viewSide = $state<1 | -1>(1);
  let viewIndex = 0;

  $effect.pre(() => {
    const index = SESSION_VIEWS.indexOf(views.view);
    if (index === viewIndex) return;

    viewSide = index > viewIndex ? 1 : -1;
    viewIndex = index;
  });

  // The name of the shown session can be typed anew in its place above the console, as in
  // the side bar. Only for display: the core keeps the name.
  let renamingId = $state<string | null>(null);
  let newName = $state('');

  function startRename(session: Session) {
    renamingId = session.id;
    newName = session.title ?? '';
  }

  function finishRename(keep: boolean) {
    const id = renamingId;
    if (id === null) return;

    renamingId = null;
    if (keep) void sessions.rename(id, newName);
  }

  // A view reads what it shows when it comes up: both anew each time, since
  // files change without the session, too.
  const shownId = $derived(sessions.selectedId);
  const shownView = $derived(views.view);
  // The tree of the project keeps itself up to date while it is to be seen (spec 0043): the
  // core watches its open folders. What is watched follows the session, the filter and the
  // folders that are open.
  $effect(() => sessionFiles.watch(sessions.selected !== null && views.view === 'files'));
  /** How many files of the shown session are not committed, for the tab of the files. */
  const uncommittedCount = $derived(
    sessionFiles.sessionId === shownId ? sessionFiles.countOf('uncommitted') : 0,
  );

  /** How many sources the shown session has, for their tab. */
  const sourcesCount = $derived(
    sessionSources.sessionId === shownId ? sessionSources.entries.length : 0,
  );

  $effect(() => {
    void shownId;
    const view = shownView;

    untrack(() => {
      const session = sessions.selected;
      if (session === null) return;

      const title = session.title ?? t('sessions.untitled');
      if (view === 'timeline') void sessionTimeline.openSession(session, title);

      // Always read: the tab of the files counts what is not committed.
      if (sessionFiles.sessionId !== session.id) void sessionFiles.open(session, title);
      else if (view === 'files') void sessionFiles.refresh();

      // Always read, too: its tab counts the entries.
      if (sessionSources.sessionId !== session.id) void sessionSources.open(session);
      else if (view === 'sources') void sessionSources.refresh();
    });
  });

  /** Shows a session with one of its views, e.g. from its menu in the side bar. */
  async function showSessionView(session: Session, view: SessionView) {
    await sessions.select(session.id);
    views.show(view);
  }

  /** Ctrl+F searches the project while its files are shown and nothing lies above them, Ctrl+Shift+F
   *  opens the search over all sessions, Ctrl+K the filter of the side bar, Ctrl+comma the settings. */
  function onShortcut(event: KeyboardEvent) {
    const onlyControl = event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
    if (onlyControl && event.key === ',') {
      event.preventDefault();
      settings.open();
      return;
    }
    if (onlyControl && event.key.toLowerCase() === 'k') {
      // The filter of the side bar; the narrow rail has none, and a dialog keeps its keys.
      const head = document.querySelector('.sidebar-head');
      if (head === null || document.querySelector('[aria-modal="true"]') !== null) return;

      event.preventDefault();
      sidebarSearching = true;
      void tick().then(() => head.querySelector('input')?.focus());
      return;
    }
    if (onlyControl && event.key.toLowerCase() === 'f') {
      const filesShown =
        sessions.selected !== null &&
        views.view === 'files' &&
        file.path === null &&
        gitLog.project === null;
      if (!filesShown || document.querySelector('[aria-modal="true"]') !== null) return;

      event.preventDefault();
      projectSearch.open();
      return;
    }

    const controlAndShift = event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey;
    if (!controlAndShift || event.key.toLowerCase() !== 'f') return;

    event.preventDefault();
    globalSearch.open();
  }

  /** A session that runs outside Tower can be shown only if it is open in Tower, too. */
  function canOpenFound(found: { sessionId: string; runningOutside: boolean }): boolean {
    return !found.runningOutside || sessions.list.some((session) => session.id === found.sessionId);
  }

  /** A session clicked in the side bar comes to the front: the log, the merge requests and a
   *  file slide out again. */
  function closeSlides() {
    mergeRequests?.close();
    gitLog.close();
    file.close();
    void editor.close();
  }

  /** The log takes the place of a file that is shown. */
  async function openGitLog({ path, name }: Project) {
    mergeRequests?.close();
    await gitLog.show({ path, name });
  }

  /** The merge requests take the place of the log or a file (spec 0027, O2). */
  async function openMergeRequests({ path, name }: Project) {
    gitLog.close();
    file.close();
    await mergeRequests?.show({ path, name });
  }

  /** The branch in the header opens the log of its project, and a second click closes it. */
  function toggleGitLog(project: Project) {
    if (gitLog.project?.path === project.path) gitLog.close();
    else void openGitLog(project);
  }

  /** The badge of the merge requests opens their list, and a second click closes it. */
  function toggleMergeRequests(project: Project) {
    if (mergeRequests?.project?.path === project.path) mergeRequests.close();
    else void openMergeRequests(project);
  }

  // Whether the project lives on GitLab or GitHub, and what waits there (O1).
  $effect(() => {
    const path = selectedProject?.path;
    if (path !== undefined) untrack(() => void mergeRequests?.loadBadge(path));
  });

  // The list belongs to its project, like the log.
  $effect(() => {
    const path = selectedProject?.path;
    untrack(() => {
      if (mergeRequests?.project && mergeRequests.project.path !== path) mergeRequests.close();
    });
  });

  $effect(() => {
    if (gitLog.project !== null) untrack(() => file.close());
  });

  // The editor belongs to the session it was opened in.
  $effect(() => {
    void shownId;
    return () => untrack(() => void editor.close());
  });

  // Over the log it goes with the log.
  $effect(() => {
    if (gitLog.project !== null) return;
    untrack(() => {
      if (editor.origin === 'gitLog') void editor.close();
    });
  });

  /** Where the editor lies, or `null` while it is closed. */
  const editorOver = $derived(editor.shown ? editor.origin : null);

  // What was typed over the files of the session is a change there, too.
  let wasOverFiles = false;
  $effect(() => {
    const over = editorOver === 'files';
    if (wasOverFiles && !over) {
      untrack(() => void editor.atRest().then(() => sessionFiles.refresh()));
    }
    wasOverFiles = over;
  });

  // The log belongs to its project: another one closes it (spec 0021, O4).
  $effect(() => {
    const path = selectedProject?.path;
    untrack(() => {
      if (gitLog.project !== null && gitLog.project.path !== path) gitLog.close();
    });
  });

  function count(state: SessionState): string {
    return `${sessions.asking(state)}`;
  }

  // The account of the session is known from there, and with it its limits.
  $effect(() => {
    if (game.shown) untrack(() => void recentSessions.load());
  });

  /** How things stand with Claude, for the game. */
  function claudeNow() {
    const session = sessions.selected;
    const account = (session && recentSessions.accountOf(session.id)) ?? 'main';
    return claudeInGame(
      session,
      sessions.list,
      usage.accounts.find((known) => known.account === account),
      Date.now() / 1000,
    );
  }
</script>

<!-- A branch or files may have changed while the user was in another window. -->
<svelte:window
  onfocus={() => {
    void projects.load();
    measureRemote();
    void usage.load();
    if (sessions.selected !== null) {
      void sessionFiles.refresh();
      void sessionSources.refresh();
    }
    void gitLog.refresh();
  }}
  onkeydown={onShortcut}
/>

<div class="window">
  <!-- A title bar is moved with the mouse only; the keyboard moves a window through the desktop. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header onmousedown={onTitleBarDown} ondblclick={onTitleBarDoubleClick}>
    <PopupMenu
      label={t('app.menu')}
      icon="bars"
      side="left"
      items={[
        {
          label: t('projects.add'),
          icon: MENU_ICONS.add,
          run: () => void projects.addFromDialog(),
        },
        {
          label: t('search.all.title'),
          icon: MENU_ICONS.search,
          separated: true,
          run: () => globalSearch.open(),
        },
        {
          label: t('timeline.title.all'),
          icon: MENU_ICONS.timeline,
          run: () => void timeline.openAll(),
        },
        { label: t('favorites.title'), icon: MENU_ICONS.favorites, run: () => favorites.open() },
        {
          label: t('settings.title'),
          icon: MENU_ICONS.settings,
          separated: true,
          run: () => settings.open(),
        },
      ]}
    />
    <Button
      icon
      label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
      pressed={collapsed}
      onclick={() => collapse(!collapsed)}
    >
      <svg aria-hidden="true" width="16" height="14" viewBox="0 0 16 14" fill="none">
        <rect x="1" y="1" width="14" height="12" rx="2" stroke="currentColor" stroke-width="1.4" />
        <path d="M6 1v12" stroke="currentColor" stroke-width="1.4" />
      </svg>
    </Button>
    <span class="wordmark" class:dev={shell.development}>
      {#if shell.development}<span class="development">{t('app.development')}</span>{/if}{t(
        'app.name',
      )}
    </span>
    {#if selectedProject}
      <span class="project">{selectedProject.name}</span>
      {#if selectedProject.branch !== null}
        <Button
          variant="soft"
          class="branch"
          size="sm"
          tone="info"
          title={t('git_log.open', { name: selectedProject.name })}
          aria-label={t('git_log.open', { name: selectedProject.name })}
          pressed={gitLog.project?.path === selectedProject.path}
          onclick={() => toggleGitLog(selectedProject)}
        >
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
            <circle cx="3" cy="2.5" r="1.5" stroke="currentColor" />
            <circle cx="3" cy="9.5" r="1.5" stroke="currentColor" />
            <circle cx="9" cy="4" r="1.5" stroke="currentColor" />
            <path d="M3 4v4M9 5.5c0 2-3 1.5-6 2.5" stroke="currentColor" />
          </svg>
          {selectedProject.branch}
        </Button>
        {@const { toPull = 0, toPush = 0 } = gitRemote.distance[selectedProject.path] ?? {}}
        {@const busy = gitRemote.running[selectedProject.path] !== undefined}
        {#if toPull > 0}
          {@const label = t('git_log.to_pull', { count: `${toPull}` })}
          <Button
            class="distance"
            variant="quiet"
            tone="info"
            title={label}
            aria-label={label}
            disabled={busy}
            onclick={() =>
              void gitRemote.pull(selectedProject.path, selectedProject.branch ?? '', true)}
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M4.5 12.5H4a3 3 0 0 1-.5-5.96A4.5 4.5 0 0 1 12.2 5.5 3.5 3.5 0 0 1 12 12.5h-.5"
              />
              <path d="M8 8v6M6 12l2 2 2-2" />
            </svg>
            {toPull}
          </Button>
        {/if}
        {#if toPush > 0}
          {@const label = t('git_log.to_push', { count: `${toPush}` })}
          <Button
            class="distance"
            variant="quiet"
            tone="warning"
            title={label}
            aria-label={label}
            disabled={busy}
            onclick={() =>
              void gitRemote.preparePush(selectedProject.path, selectedProject.branch ?? '')}
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M4.5 12.5H4a3 3 0 0 1-.5-5.96A4.5 4.5 0 0 1 12.2 5.5 3.5 3.5 0 0 1 12 12.5h-.5"
              />
              <path d="M8 14V8M6 10l2-2 2 2" />
            </svg>
            {toPush}
          </Button>
        {/if}
      {/if}
      {@const badge = mergeRequests?.badges[selectedProject.path]}
      {#if badge}
        {@const label =
          badge.waiting > 0
            ? `${t('mr.open', { name: selectedProject.name })} · ${t('mr.waiting', { count: `${badge.waiting}` })}`
            : t('mr.open', { name: selectedProject.name })}
        <Button
          variant="soft"
          size="sm"
          title={label}
          aria-label={label}
          pressed={mergeRequests?.project?.path === selectedProject.path}
          onclick={() => toggleMergeRequests(selectedProject)}
        >
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none">
            <circle cx="4.5" cy="3.5" r="1.8" stroke="currentColor" />
            <circle cx="4.5" cy="12.5" r="1.8" stroke="currentColor" />
            <circle cx="11.5" cy="12.5" r="1.8" stroke="currentColor" />
            <path
              d="M4.5 5.3v5.4M11.5 10.7V7a2.5 2.5 0 0 0-2.5-2.5H7M8.5 3l-1.5 1.5L8.5 6"
              stroke="currentColor"
            />
          </svg>
          {t('mr.button')}
          {#if badge.waiting > 0}<Badge count tone="urgent">{badge.waiting}</Badge>{/if}
        </Button>
      {/if}
    {/if}
    <span class="spacer"></span>
    <Button icon label={t('settings.title')} onclick={() => settings.open()}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
        <!-- The teeth are a broken ring around the wheel. -->
        <circle
          cx="8"
          cy="8"
          r="6.2"
          stroke="currentColor"
          stroke-width="2"
          stroke-dasharray="2.6 2.27"
        />
        <circle cx="8" cy="8" r="4.6" stroke="currentColor" stroke-width="1.4" />
        <circle cx="8" cy="8" r="1.5" stroke="currentColor" stroke-width="1.3" />
      </svg>
    </Button>
    <WindowControls
      {t}
      onMinimize={windowFrame.minimizeWindow}
      onToggleMaximize={windowFrame.toggleMaximizeWindow}
      onClose={windowFrame.closeWindow}
    />
  </header>
  <div class="band" aria-hidden="true"></div>

  <div class="body">
    {#if collapsed}
      <aside class="rail" aria-label={t('projects.title')}>
        <SidebarRail
          {projects}
          {sessions}
          bind:query={sidebarQuery}
          accounts={usage.accounts}
          locale={shell.locale}
          refreshing={usage.refreshing}
          onRefresh={(account) => void usage.refresh(account)}
          onSessionPicked={closeSlides}
          {t}
        />
      </aside>
      <div class="rail-edge" aria-hidden="true"></div>
    {:else}
      <aside aria-label={t('projects.title')} style:flex-basis="{sidebarWidth}px">
        {#if projects.list.length > 0}
          {@const foldable = [...new Set(sessions.list.map((session) => session.projectPath))]}
          {@const active = selectedProject?.path ?? null}
          {@const anyOpen = collapsedProjects.anyOpen(foldable, active)}
          {@const foldAll = t(anyOpen ? 'projects.collapse_all' : 'projects.expand_all')}
          <!-- The head of the list: what it is, and the two tools that act on it. The lens puts
               the line to filter in the place of the heading. -->
          <div class="sidebar-head">
            {#if sidebarSearching || sidebarQuery !== ''}
              <div
                class="filter"
                onfocusout={() => {
                  if (sidebarQuery === '') sidebarSearching = false;
                }}
              >
                <SidebarFilterField
                  bind:query={sidebarQuery}
                  focused={sidebarSearching}
                  {t}
                  onEnter={openFirstHit}
                  onLeave={() => (sidebarSearching = false)}
                />
              </div>
            {:else}
              <span class="heading">
                {t('projects.title')}
                <span class="number">{projects.list.length}</span>
              </span>
            {/if}
            <!-- Pressing the lens must not take the focus from the field first: the field would
                 close on losing it, and the click would open it again. -->
            <Button
              variant="quiet"
              icon
              label={t('sidebar.filter.label')}
              pressed={sidebarSearching || sidebarQuery !== ''}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => {
                if (sidebarSearching || sidebarQuery !== '') {
                  sidebarQuery = '';
                  sidebarSearching = false;
                } else {
                  sidebarSearching = true;
                }
              }}
            >
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="6" cy="6" r="4.2" stroke="currentColor" stroke-width="1.4" />
                <path
                  d="M9.2 9.2L12.5 12.5"
                  stroke="currentColor"
                  stroke-width="1.4"
                  stroke-linecap="round"
                />
              </svg>
            </Button>
            <Button
              variant="quiet"
              icon
              label={foldAll}
              onclick={() =>
                anyOpen
                  ? collapsedProjects.collapseAll(foldable, active)
                  : collapsedProjects.expandAll()}
            >
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                {#if anyOpen}
                  <path
                    d="M4 2.5 7 5.5l3-3M4 11.5l3-3 3 3"
                    stroke="currentColor"
                    stroke-width="1.4"
                  />
                {:else}
                  <path
                    d="M4 5.5 7 2.5l3 3M4 8.5l3 3 3-3"
                    stroke="currentColor"
                    stroke-width="1.4"
                  />
                {/if}
              </svg>
            </Button>
          </div>
        {/if}
        <div class="projects">
          <ProjectList
            {projects}
            {sessions}
            {t}
            onNewSession={(project) => newSession.open(project)}
            onStashes={(project) => void stashes.open(project)}
            onTimeline={(project) => void timeline.openProject(project)}
            onSessionTimeline={(session) => void showSessionView(session, 'timeline')}
            onSessionFiles={(session) => void showSessionView(session, 'files')}
            onSessionPicked={closeSlides}
            {conflicts}
            collapsed={collapsedProjects}
            query={sidebarQuery}
          />
        </div>
        <UsagePanel
          accounts={usage.accounts}
          refreshing={usage.refreshing}
          onRefresh={(account) => void usage.refresh(account)}
          onRefreshAll={() => void usage.refreshAll()}
          locale={shell.locale}
          {t}
        />
      </aside>

      <Splitter
        width={sidebarWidth}
        min={SIDEBAR_MIN}
        max={SIDEBAR_MAX}
        label={t('sidebar.resize')}
        onResize={resizeSidebar}
      />
    {/if}

    <main>
      {#if sessions.selected}
        {@const session = sessions.selected}
        {@const project = projects.list.find((one) => one.path === session.projectPath)}
        <div class="session">
          <div class="place">
            {#if session.id === renamingId}
              <form
                class="where"
                onsubmit={(event) => {
                  event.preventDefault();
                  finishRename(true);
                }}
              >
                <!-- Leaving the field keeps what was typed, like pressing Enter. -->
                <TextField
                  class="new-name"
                  size="sm"
                  aria-label={t('sessions.rename.field')}
                  bind:value={newName}
                  {@attach (field) => {
                    field.focus();
                    field.select();
                  }}
                  onblur={() => finishRename(true)}
                  onkeydown={(event) => {
                    if (event.key === 'Escape') finishRename(false);
                  }}
                />
              </form>
            {:else}
              <span class="where">
                <strong ondblclick={() => startRename(session)}>
                  {session.title ?? t('sessions.untitled')}
                </strong>
              </span>
            {/if}
            <div class="views" role="group" aria-label={t('views.label')}>
              {#each SESSION_VIEWS as view (view)}
                <button
                  type="button"
                  aria-pressed={views.view === view}
                  aria-describedby={view === 'files' && uncommittedCount > 0
                    ? 'uncommitted-files'
                    : view === 'sources' && sourcesCount > 0
                      ? 'sources-count'
                      : undefined}
                  onclick={() => views.show(view)}
                >
                  {t(VIEW_TEXTS[view])}
                  {#if view === 'conversation' && views.conversationHasNews}
                    <span class="news" role="img" aria-label={t('views.news')}></span>
                  {/if}
                  {#if view === 'files' && uncommittedCount > 0}
                    <span class="count" aria-hidden="true">{uncommittedCount}</span>
                    <span id="uncommitted-files" hidden>
                      {t('views.uncommitted', { count: `${uncommittedCount}` })}
                    </span>
                  {/if}
                  {#if view === 'sources' && sourcesCount > 0}
                    <span class="count" aria-hidden="true">{sourcesCount}</span>
                    <span id="sources-count" hidden>
                      {t('sources.count', { count: `${sourcesCount}` })}
                    </span>
                  {/if}
                </button>
              {/each}
            </div>
          </div>
          {#if search.shown && views.view === 'conversation'}
            <SessionSearchBar {search} {t} onClose={() => search.close()} />
          {/if}
          <div class="shown">
            <Console
              {sessions}
              {terminals}
              locale={shell.locale}
              modes={shell.permissionModes}
              {search}
              {favorites}
              {t}
              aside={views.view !== 'conversation'}
              {dictation}
              bashChanges={bashChanges.on}
              pass={{
                project: project?.name ?? '',
                branch: project?.branch,
                account: recentSessions.accountOf(session.id),
                number: sessions.list.length,
              }}
              onOpenFile={(path, place, pdfFile, options) =>
                void (pdfFile !== undefined
                  ? file.openWithFile(path, session.projectPath, pdfFile)
                  : options === undefined
                    ? editor.open(path, session.projectPath, place ?? null)
                    : file.open(path, session.projectPath, place, options))}
              covered={editorOver === 'conversation'}
            >
              {#snippet over()}
                {#if editorOver === 'conversation'}
                  {@render fileEditor(
                    views.view === 'conversation' && gitLog.project === null,
                    session.state === 'needsYou',
                  )}
                {/if}
              {/snippet}
            </Console>
            {#if views.view !== 'conversation'}
              {#key views.view}
                <div
                  class="other"
                  inert={views.view === 'files' && editorOver === 'files'}
                  in:slideSideways={{ duration: VIEW_SLIDE_MS, side: viewSide }}
                  out:slideSideways={{ duration: VIEW_SLIDE_MS, side: viewSide === 1 ? -1 : 1 }}
                >
                  {#if views.view === 'timeline'}
                    <SessionTimelineView
                      timeline={sessionTimeline}
                      files={sessionFiles}
                      {sessions}
                      locale={shell.locale}
                      {t}
                      listWidth={viewListWidth}
                      onShowCommand={(toolId) => sessions.showToolCall(toolId)}
                      onShowFile={(path) => {
                        views.show('files');
                        void sessionFiles.reveal(path);
                      }}
                    />
                  {:else if views.view === 'files'}
                    <SessionFilesView
                      files={sessionFiles}
                      locale={shell.locale}
                      {t}
                      listWidth={viewListWidth}
                      onShowCommand={(toolId) => sessions.showToolCall(toolId)}
                      onOpenFile={(path, projectPath, place) =>
                        void editor.open(path, projectPath, place, 'files')}
                      onSearch={() => projectSearch.open()}
                    />
                  {:else if views.view === 'sources'}
                    <SessionSourcesView
                      sources={sessionSources}
                      locale={shell.locale}
                      {t}
                      listWidth={viewListWidth}
                      onShowCommand={(toolId) => sessions.showToolCall(toolId)}
                      onOpenFile={(path) => void file.open(path, session.projectPath)}
                    />
                  {:else if views.view === 'favorites'}
                    <section class="view" aria-label={t('favorites.title')}>
                      <FavoritesList
                        {favorites}
                        items={favorites.ofSession(session.id)}
                        empty={t('favorites.empty_session')}
                        locale={shell.locale}
                        {t}
                        listWidth={viewListWidth}
                      />
                    </section>
                  {:else}
                    <CommandsView
                      {sessions}
                      locale={shell.locale}
                      {t}
                      listWidth={viewListWidth}
                      onOpenFile={(path) => void file.open(path, session.projectPath)}
                    />
                  {/if}
                </div>
              {/key}
              {#if views.view === 'files' && editorOver === 'files'}
                {@render fileEditor(gitLog.project === null, session.state === 'needsYou')}
              {/if}
            {/if}
          </div>
        </div>
      {:else if overviewProject}
        {@const project = overviewProject}
        <ProjectOverview
          {project}
          sessions={sessions.ofProject(project.path)}
          {overview}
          recent={recentSessions.list}
          {now}
          {conflicts}
          requests={mergeRequests?.marks[project.path] ?? []}
          forge={mergeRequests?.badges[project.path] != null}
          distance={gitRemote.distance[project.path]}
          remoteBusy={gitRemote.running[project.path] !== undefined}
          locale={shell.locale}
          {t}
          onOpenSession={(session) => void sessions.select(session.id)}
          onSendSuggestion={(session) => void sessions.sendTo(session.id, session.suggestion ?? '')}
          onOpenReview={(number) =>
            void openMergeRequests(project).then(() => mergeRequests?.openReview(number))}
          onMergeRequests={() => void openMergeRequests(project)}
          onPull={() => void gitRemote.pull(project.path, project.branch ?? '', true)}
          onPush={() => void gitRemote.preparePush(project.path, project.branch ?? '')}
          onFetch={() => void gitRemote.fetch(project.path)}
          onOpenFolder={() => void projects.openFolder(project.path)}
          onOpenTerminal={() => void projects.openTerminal(project.path)}
          onResume={(session) => void sessions.open({ kind: 'resume', project, session })}
          onNewSession={() => newSession.open(project)}
          onTimeline={() => void timeline.openProject(project)}
          onStashes={() => void stashes.open(project)}
          onGitLog={() => void openGitLog(project)}
        />
      {:else}
        <StartPage
          {flights}
          {news}
          {now}
          locale={shell.locale}
          {t}
          onOpen={(id) => void sessions.select(id)}
          onMergeRequests={(path) => {
            const project = projects.list.find((one) => one.path === path);
            if (!project) return;
            projects.select(path);
            void openMergeRequests(project);
          }}
          onUpdate={() => (updateShown = true)}
          onClaudeUpdate={() => void claudeUpdate.update()}
        />
      {/if}
      {#if gitLog.project !== null}
        <div class="file" transition:slideFromRight={{ duration: MOTION_MEDIUM }}>
          <GitLog
            log={gitLog}
            remote={gitRemote}
            favorites={branchFavorites}
            widths={gitLogWidths}
            split={gitLogSplit}
            locale={shell.locale}
            {t}
            onOpenFile={(path, projectPath, place) =>
              void editor.open(path, projectPath, place, 'gitLog')}
            requests={mergeRequests?.marks[gitLog.project.path] ?? []}
            onOpenReview={mergeRequests
              ? (number) => {
                  const project = gitLog.project;
                  if (project) void mergeRequests.openFromLog(project, number);
                }
              : undefined}
            covered={mergeRequests?.project != null || editorOver === 'gitLog'}
          />
        </div>
      {/if}
      {#if editorOver === 'gitLog'}
        {@render fileEditor(true, sessions.selected?.state === 'needsYou')}
      {/if}
      {#if mergeRequests && mergeRequests.project !== null}
        <div class="file" transition:slideFromRight={{ duration: MOTION_MEDIUM }}>
          <MergeRequests requests={mergeRequests} locale={shell.locale} {t} />
        </div>
      {/if}
      {#if file.path !== null}
        <div class="file" transition:slideFromRight={{ duration: MOTION_MEDIUM }}>
          <FileViewer {file} locale={shell.locale} {t} />
        </div>
      {/if}
    </main>
  </div>

  <footer>
    <button
      class="version"
      type="button"
      title={t('footer.update_ask')}
      aria-busy={update.asking}
      onclick={() => void askForUpdate()}
    >
      <span>{t('app.version', { version: shell.version })}</span>
      {#if update.asking}
        <span>{t('footer.update_checking')}</span>
      {:else if update.found?.kind === 'current'}
        <span>{t('footer.update_current')}</span>
      {/if}
    </button>
    {#if update.found?.kind === 'available'}
      <UpdateNotice found={update.found} own={shell.version} bind:open={updateShown} {t} />
    {/if}
    {#if memory.megabytes !== null}
      <span class="memory">{t('footer.memory', { megabytes: `${memory.megabytes}` })}</span>
    {/if}
    <span class="counts">
      <span class="needs-you">{t('footer.needs_you', { count: count('needsYou') })}</span>
      <span class="your-turn">{t('footer.your_turn', { count: count('yourTurn') })}</span>
      <span class="working">{t('footer.working', { count: count('working') })}</span>
    </span>
  </footer>
</div>

{#snippet fileEditor(inFront: boolean, needsYou: boolean)}
  <div class="editor" transition:slideFromRight={{ duration: MOTION_MEDIUM }}>
    <FileEditor
      {editor}
      active={inFront && file.path === null && mergeRequests?.project == null}
      {needsYou}
      canTellClaude={sessions.selected !== null}
      loadImage={(source, document) => file.loadImageOf(source, document)}
      {t}
    />
  </div>
{/snippet}

<NewSessionDialog dialog={newSession} {t} locale={shell.locale} />

{#if timeline.scope !== null}
  <TimelineDialog
    {timeline}
    locale={shell.locale}
    {t}
    onShowToolCall={(toolId) => {
      timeline.close();
      sessions.showToolCall(toolId);
    }}
    onOpenFile={(path, projectPath) => {
      timeline.close();
      void file.open(path, projectPath);
    }}
  />
{/if}

{#if globalSearch.shown}
  <GlobalSearchDialog search={globalSearch} locale={shell.locale} {t} canOpen={canOpenFound} />
{/if}

{#if projectSearch.shown}
  <ProjectSearchDialog search={projectSearch} locale={shell.locale} {t} />
{/if}

{#if game.shown}
  <GameDialog {game} claude={claudeNow} {t} />
{/if}

{#if favorites.shown}
  <FavoritesDialog {favorites} sessionId={sessions.selectedId} locale={shell.locale} {t} />
{/if}
{#if favorites.asking !== null}
  <ConfirmDialog
    topic={t('dialog.sure')}
    text={t('favorites.confirm')}
    confirmLabel={t('favorites.remove')}
    cancelLabel={t('dialog.cancel')}
    onConfirm={() => void favorites.confirmRemove()}
    onCancel={() => favorites.cancelRemove()}
  />
{/if}

{#if stashes.project !== null}
  <StashDialog {stashes} locale={shell.locale} {t} />
{/if}
{#if settings.shown}
  <SettingsDialog {settings} {textSize} {bashChanges} {gitLogSplit} {t} />
{/if}
{#if sessions.namingId !== null}
  <NameSessionDialog
    {t}
    onName={(name) => void sessions.nameCleared(name)}
    onSkip={() => sessions.skipNaming()}
  />
{/if}
{#if sessions.closingId !== null}
  <ConfirmDialog
    topic={t('dialog.sure')}
    text={t('sessions.close.confirm')}
    confirmLabel={t('sessions.close.yes')}
    cancelLabel={t('dialog.cancel')}
    onConfirm={() => void sessions.confirmClose()}
    onCancel={() => sessions.cancelClose()}
  />
{/if}
{#if sessions.quitRequest !== null}
  <ConfirmDialog
    topic={t('dialog.sure')}
    text={t('app.quit.confirm', { count: `${sessions.quitRequest}` })}
    confirmLabel={t('app.quit.yes')}
    cancelLabel={t('dialog.cancel')}
    onConfirm={() => void sessions.confirmQuit()}
    onCancel={() => sessions.cancelQuit()}
  />
{/if}
{#if gitRemote.asking !== null}
  {@const checkout = gitRemote.asking.kind === 'checkout'}
  <ConfirmDialog
    topic={t('dialog.sure')}
    text={t(checkout ? 'git_log.remote.checkout_at_work' : 'git_log.remote.pull_at_work')}
    confirmLabel={t(checkout ? 'git_log.remote.checkout' : 'git_log.remote.pull_yes')}
    cancelLabel={t('dialog.cancel')}
    onConfirm={() => void gitRemote.confirm()}
    onCancel={() => gitRemote.cancelAsking()}
  />
{/if}

{#if gitRemote.push !== null}
  {@const { projectPath, preview } = gitRemote.push}
  <GitPushDialog
    {preview}
    loadCommit={(id) => gitRemote.loadCommit(projectPath, id)}
    loadDiff={(id, file) => gitRemote.loadCommitDiff(projectPath, id, file)}
    widths={gitLogWidths}
    locale={shell.locale}
    {t}
    onRemote={(remote) => void gitRemote.preparePush(projectPath, preview.branch, remote)}
    onPush={() => void gitRemote.confirmPush()}
    onClose={() => gitRemote.closePush()}
  />
{/if}

{#if gitRemote.output !== null}
  <GitOutputDialog output={gitRemote.output} {t} onClose={() => gitRemote.closeOutput()} />
{/if}

<ToastStack {toasts} {t} />

<style>
  .window {
    display: flex;
    flex-direction: column;
    height: 100vh;
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--space-16);
    height: 44px;
    padding: 0 var(--space-8) 0 var(--space-10);
    background: var(--color-surface-chrome);
    /* Moving the window must not mark the title's text. */
    user-select: none;
  }

  .wordmark {
    --wordmark-from: var(--color-brand-primary);
    --wordmark-via: var(--color-brand-primary-end);
    --wordmark-to: var(--color-brand-highlight);

    padding-right: var(--space-4);
    font-size: var(--font-size-2xl);
    font-style: italic;
    font-weight: var(--font-weight-display);
    letter-spacing: -0.02em;
    color: transparent;
    /* Two layers, both cut to the letters: a narrow streak of light that waits beyond the left edge,
       and Tower's colours underneath. */
    background:
      linear-gradient(
          100deg,
          transparent 44%,
          color-mix(in srgb, white var(--tint-strong), transparent) 50%,
          transparent 56%
        )
        100% 0 / 250% 100% no-repeat,
      linear-gradient(90deg, var(--wordmark-from), var(--wordmark-via) 60%, var(--wordmark-to));
    -webkit-background-clip: text;
    background-clip: text;
    filter: blur(0)
      drop-shadow(
        var(--glow-sm) color-mix(in srgb, var(--wordmark-from) var(--tint-strong), transparent)
      );
    /* Once, when the window opens: the name comes into focus out of a haze, its glow flares up and
       settles, and a streak of light runs across the letters. */
    animation:
      ignite var(--motion-pulse) var(--ease) 1 both,
      glint var(--motion-pulse) var(--ease) 550ms 1 both;
  }

  /* A Tower built for development wears the second brand gradient, like its icon, so that it is
     not mistaken for the installed one. */
  .wordmark.dev {
    --wordmark-from: var(--color-brand-secondary);
    --wordmark-via: var(--color-brand-secondary-end);
    --wordmark-to: var(--color-brand-secondary-end);
  }

  @keyframes ignite {
    0% {
      opacity: 0;
      transform: translateX(-10px) skewX(-14deg);
      filter: blur(9px)
        drop-shadow(0 0 0 color-mix(in srgb, var(--wordmark-from) var(--tint-hover), transparent));
    }

    55% {
      opacity: 1;
      transform: none;
      filter: blur(0)
        drop-shadow(
          var(--glow-lg) color-mix(in srgb, var(--wordmark-from) var(--tint-strong), transparent)
        );
    }

    100% {
      opacity: 1;
      transform: none;
      filter: blur(0)
        drop-shadow(
          var(--glow-sm) color-mix(in srgb, var(--wordmark-from) var(--tint-strong), transparent)
        );
    }
  }

  /* The streak crosses from beyond the left edge to beyond the right one. */
  @keyframes glint {
    from {
      background-position:
        100% 0,
        0 0;
    }

    to {
      background-position:
        0 0,
        0 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .wordmark {
      animation: none;
    }
  }

  .project {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .spacer {
    flex: 1;
  }

  /* Branch and merge requests are pills of the same height, side by side. */
  header :global(.branch) {
    margin-left: -4px;
  }

  /* What waits to be pulled or pushed: a cloud with its arrow and the number, nothing more. */
  header :global(.distance) {
    margin-left: -6px;
  }

  header :global(.distance svg) {
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* The band of Tower's colours under the header. It drifts very slowly. A layer three windows
     wide moves as a whole: a moving background would be painted anew for every picture. */
  .band {
    flex: none;
    height: 2px;
    overflow: hidden;
    box-shadow: var(--glow-sm)
      color-mix(in srgb, var(--color-brand-primary) var(--tint-line), transparent);
  }

  .band::before {
    display: block;
    width: 300%;
    height: 100%;
    content: '';
    background: linear-gradient(
      90deg,
      var(--color-brand-primary),
      var(--color-brand-primary-end),
      var(--color-brand-highlight),
      var(--color-brand-secondary-end),
      var(--color-brand-secondary),
      var(--color-brand-primary)
    );
    background-size: calc(100% / 1.5) 100%;
    animation: drift 45s linear infinite;
  }

  @keyframes drift {
    to {
      transform: translateX(calc(-100% / 1.5));
    }
  }

  .body {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  aside.rail {
    flex-basis: 56px;
  }

  .rail-edge {
    flex: none;
    width: 1px;
    background: var(--color-surface-line-strong);
  }

  aside {
    flex: 0 0 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    max-width: 70vw;
    background: var(--color-surface-chrome);
  }

  .projects {
    flex: 1;
    min-height: 0;
    /* More room on the right: the scroll bar lies over the list and widens under the pointer,
       and must not cover the three dots of a row. */
    padding: var(--space-12) var(--space-16) var(--space-12) var(--space-8);
    overflow-y: auto;
  }

  .sidebar-head {
    display: flex;
    flex: none;
    gap: var(--space-2);
    align-items: center;
    padding: var(--space-6) var(--space-10) var(--space-6) var(--space-12);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .sidebar-head .heading {
    flex: 1;
    min-width: 0;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .sidebar-head .number {
    margin-left: var(--space-4);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-faint);
  }

  /* The line draws itself out from the left when the lens calls it. */
  .sidebar-head .filter {
    flex: 1;
    min-width: 0;
    margin-right: var(--space-6);
    transform-origin: left;
    animation: draw-out var(--motion-medium) var(--ease) both;
  }

  @keyframes draw-out {
    from {
      opacity: 0;
      transform: scaleX(0.4);
    }
  }

  main {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .editor {
    position: absolute;
    inset: 0;
    z-index: var(--layer-panel);
  }

  .file {
    position: absolute;
    inset: 0;
    z-index: var(--layer-panel);
  }

  /* A session with its views (spec 0019): the place line with the tabs, below it the view. */
  .session {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .place {
    flex: none;
    display: flex;
    gap: var(--space-16);
    align-items: stretch;
    min-height: 42px;
    padding: 0 var(--space-12) 0 var(--space-16);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .where {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-width: 0;
    font-size: var(--font-size-md);
    color: var(--color-text-faint);
    white-space: nowrap;
  }

  .where strong {
    overflow: hidden;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
  }

  .where :global(.new-name) {
    width: 260px;
    min-width: 0;
  }

  .views {
    position: relative;
    flex: none;
    display: flex;
    gap: var(--space-2);
    padding-left: var(--space-12);
  }

  /* A short line parts the name of the session from its tabs. */
  .views::before {
    position: absolute;
    top: 50%;
    left: 0;
    width: 1px;
    height: 16px;
    content: '';
    background: var(--color-surface-line-strong);
    transform: translateY(-50%);
  }

  .views button {
    position: relative;
    padding: 0 var(--space-12);
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .views button:hover {
    color: var(--color-text-strong);
  }

  .views button[aria-pressed='true'] {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .views button[aria-pressed='true']::after {
    content: '';
    position: absolute;
    inset: auto 8px -1px;
    height: 2px;
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border-radius: var(--radius-xs);
    box-shadow: var(--glow-sm) var(--color-brand-primary);
  }

  /* Something new in the conversation while another view is shown. */
  .count {
    display: inline-block;
    min-width: 16px;
    padding: 0 var(--space-4);
    margin-left: var(--space-6);
    font-size: 0.75em;
    line-height: 16px;
    text-align: center;
    vertical-align: middle;
    color: var(--color-text-muted);
    background: var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .news {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: var(--space-6);
    vertical-align: middle;
    background: var(--color-signal-your-turn);
    border-radius: var(--radius-full);
  }

  .shown {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .other {
    position: absolute;
    inset: 0;
    background: var(--color-surface-ink);
  }

  /* The overview of a project scrolls on its own, like the conversation. */
  footer {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-16);
    min-height: 26px;
    padding: 0 var(--space-16);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    background: var(--color-surface-chrome);
    border-top: 1px solid var(--color-surface-line);
  }

  .version {
    display: flex;
    gap: var(--space-16);
    padding: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .version:hover {
    color: var(--color-text-strong);
  }

  .counts {
    display: flex;
    gap: var(--space-16);
    margin-left: auto;
  }

  .needs-you {
    color: var(--color-signal-needs-you);
  }

  .your-turn {
    color: var(--color-signal-your-turn);
  }

  .working {
    color: var(--color-signal-working);
  }
</style>
