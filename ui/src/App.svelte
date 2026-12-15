<script lang="ts">
  // The window's frame: header, the side bar with the projects on the left, the console of
  // the selected session on the right, footer. The line between side bar and console can be
  // dragged.
  import type { AppShell, Project, Session, TextKey, WindowFrame } from './lib/bridge';
  import AccountsDialog from './lib/AccountsDialog.svelte';
  import type { AccountsState } from './lib/accounts.svelte';
  import Console from './lib/Console.svelte';
  import EmptyState from './lib/EmptyState.svelte';
  import type { FileConflictsState } from './lib/fileConflicts.svelte';
  import FileViewer from './lib/FileViewer.svelte';
  import GitLog from './lib/GitLog.svelte';
  import GitOutputDialog from './lib/GitOutputDialog.svelte';
  import GitPushDialog from './lib/GitPushDialog.svelte';
  import type { GitRemoteState } from './lib/gitRemote.svelte';
  import type { GitLogState } from './lib/gitLog.svelte';
  import type { GitLogWidths } from './lib/gitLogWidths.svelte';
  import FavoritesDialog from './lib/FavoritesDialog.svelte';
  import FavoritesList from './lib/FavoritesList.svelte';
  import type { FavoritesState } from './lib/favorites.svelte';
  import GlobalSearchDialog from './lib/GlobalSearchDialog.svelte';
  import type { GlobalSearchState } from './lib/globalSearch.svelte';
  import type { SessionSearchState } from './lib/sessionSearch.svelte';
  import type { FileViewState } from './lib/fileView.svelte';
  import type { MemoryState } from './lib/memory.svelte';
  import type { UpdateState } from './lib/update.svelte';
  import type { PluginUpdatesState } from './lib/pluginUpdates.svelte';
  import PluginUpdates from './lib/PluginUpdates.svelte';
  import UpdateNotice from './lib/UpdateNotice.svelte';
  import { slideFromRight, slideSideways } from './lib/motion';
  import { createTranslate } from './lib/i18n';
  import ConfirmDialog from './lib/ConfirmDialog.svelte';
  import NewSessionDialog from './lib/NewSessionDialog.svelte';
  import type { NewSessionState } from './lib/newSession.svelte';
  import PopupMenu from './lib/PopupMenu.svelte';
  import ProjectList from './lib/ProjectList.svelte';
  import type { SessionsState } from './lib/sessions.svelte';
  import type { DictationState } from './lib/dictation.svelte';
  import LinksDialog from './lib/LinksDialog.svelte';
  import type { LinkSetupState } from './lib/linkSetup.svelte';
  import DictationSetupDialog from './lib/DictationSetupDialog.svelte';
  import type { DictationSetupState } from './lib/dictationSetup.svelte';
  import type { TerminalsState } from './lib/terminals.svelte';
  import type { SessionFilesState } from './lib/sessionFiles.svelte';
  import SidebarRail from './lib/SidebarRail.svelte';
  import { KEEPS_NOTHING, type Kept } from './lib/kept';
  import { bashChangesSwitch, type KeptSwitch } from './lib/keptSwitch.svelte';
  import { untrack } from 'svelte';
  import type { SessionState } from './lib/bridge';
  import Splitter from './lib/Splitter.svelte';
  import StashDialog from './lib/StashDialog.svelte';
  import type { StashesState } from './lib/stashes.svelte';
  import UsagePanel from './lib/UsagePanel.svelte';
  import WindowControls from './lib/WindowControls.svelte';
  import type { UsageState } from './lib/usage.svelte';
  import type { ProjectsState } from './lib/projects.svelte';
  import type { CollapsedProjectsState } from './lib/collapsedProjects.svelte';
  import { TEXT_SIZES, type TextSizeState } from './lib/textSize.svelte';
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
    accounts,
    stashes,
    timeline,
    sessionTimeline,
    views,
    viewListWidth,
    sessionFiles,
    conflicts,
    file,
    gitLog,
    gitRemote,
    gitLogWidths,
    gitLogSplit,
    memory,
    update,
    plugins,
    search,
    globalSearch,
    favorites,
    overview,
    collapsedProjects,
    textSize,
    windowFrame,
    dictation,
    dictationSetup,
    linkSetup,
    bashChanges = bashChangesSwitch(),
    kept = KEEPS_NOTHING,
  }: {
    shell: AppShell;
    projects: ProjectsState;
    sessions: SessionsState;
    terminals: TerminalsState;
    toasts: ToastsState;
    newSession: NewSessionState;
    usage: UsageState;
    accounts: AccountsState;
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
    conflicts: FileConflictsState;
    file: FileViewState;
    /** The branches and the history of a project. */
    gitLog: GitLogState;
    /** Fetches, pulls and pushes in the log. */
    gitRemote: GitRemoteState;
    gitLogWidths?: GitLogWidths;
    /** Whether a diff of the log stands side by side. */
    gitLogSplit?: KeptSwitch;
    memory: MemoryState;
    update: UpdateState;
    /** Whether the plugins of Claude Code are up to date, shown on the start page. */
    plugins: PluginUpdatesState;
    /** The search in the conversation of the shown session. */
    search: SessionSearchState;
    /** The search over all sessions. */
    globalSearch: GlobalSearchState;
    /** The answers the user kept. */
    favorites: FavoritesState;
    /** What the overview of a project shows besides its sessions. */
    overview: ProjectOverviewState;
    /** Which projects of the side bar are collapsed. */
    collapsedProjects: CollapsedProjectsState;
    textSize: TextSizeState;
    windowFrame: WindowFrame;
    dictation?: DictationState;
    /** What dictation needs, in its dialog. Without it the menu does not offer it. */
    dictationSetup?: DictationSetupState;
    linkSetup?: LinkSetupState;
    /** Whether the files a Bash command changed stand below its line. */
    bashChanges?: KeptSwitch;
    /** Where the UI keeps things of the display across restarts. */
    kept?: Kept;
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

  const t = $derived(createTranslate(shell.texts));

  const SIDEBAR_MIN = 200;
  const SIDEBAR_MAX = 620;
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
    favorites: 'favorites.title',
  };

  /** How long one view of a session takes to slide to the next. */
  const VIEW_SLIDE_MS = 320;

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

  $effect(() => {
    void shownId;
    const view = shownView;

    untrack(() => {
      const session = sessions.selected;
      if (session === null) return;

      const title = session.title ?? t('sessions.untitled');
      if (view === 'timeline') void sessionTimeline.openSession(session, title);
      if (view !== 'timeline' && view !== 'files') return;

      if (sessionFiles.sessionId !== session.id) void sessionFiles.open(session, title);
      else if (view === 'files') void sessionFiles.refresh();
    });
  });

  /** Shows a session with one of its views, e.g. from its menu in the side bar. */
  async function showSessionView(session: Session, view: SessionView) {
    await sessions.select(session.id);
    views.show(view);
  }

  /** Ctrl+Shift+F opens the search over all sessions. */
  function onShortcut(event: KeyboardEvent) {
    const controlAndShift = event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey;
    if (!controlAndShift || event.key.toLowerCase() !== 'f') return;

    event.preventDefault();
    globalSearch.open();
  }

  /** A session that runs outside Tower can be shown only if it is open in Tower, too. */
  function canOpenFound(found: { sessionId: string; runningOutside: boolean }): boolean {
    return !found.runningOutside || sessions.list.some((session) => session.id === found.sessionId);
  }

  /** The log takes the place of a file that is shown. */
  async function openGitLog({ path, name }: Project) {
    await gitLog.show({ path, name });
  }

  $effect(() => {
    if (gitLog.project !== null) untrack(() => file.close());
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
</script>

<!-- A branch or files may have changed while the user was in another window. -->
<svelte:window
  onfocus={() => {
    void projects.load();
    void usage.load();
    if (views.view === 'files') void sessionFiles.refresh();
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
        { label: t('projects.add'), run: () => void projects.addFromDialog() },
        { label: t('timeline.title.all'), run: () => void timeline.openAll() },
        { label: t('search.all.title'), run: () => globalSearch.open() },
        { label: t('favorites.title'), run: () => favorites.open() },
        { label: t('accounts.manage'), run: () => void accounts.show() },
        ...(dictationSetup
          ? [{ label: t('dictation.setup.menu'), run: () => void dictationSetup.show() }]
          : []),
        ...(linkSetup ? [{ label: t('links.title'), run: () => void linkSetup.show() }] : []),
        {
          label: collapsed ? t('sidebar.expand') : t('sidebar.collapse'),
          run: () => collapse(!collapsed),
        },
        {
          label: t('console.changes.show'),
          checked: bashChanges.on,
          toggle: true,
          run: () => bashChanges.toggle(),
        },
        ...TEXT_SIZES.map((size) => ({
          label: t(`app.text_size.${size}`),
          checked: textSize.size === size,
          run: () => textSize.choose(size),
        })),
      ]}
    />
    <button
      type="button"
      class="sidebar-toggle"
      aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
      title={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
      aria-pressed={collapsed}
      onclick={() => collapse(!collapsed)}
    >
      <svg aria-hidden="true" width="16" height="14" viewBox="0 0 16 14" fill="none">
        <rect x="1" y="1" width="14" height="12" rx="2" stroke="currentColor" stroke-width="1.4" />
        <path d="M6 1v12" stroke="currentColor" stroke-width="1.4" />
      </svg>
    </button>
    <span class="wordmark">
      {#if shell.development}<span class="development">{t('app.development')}</span>{/if}{t(
        'app.name',
      )}
    </span>
    {#if selectedProject}
      <span class="project">{selectedProject.name}</span>
      {#if selectedProject.branch !== null}
        <button
          type="button"
          class="branch"
          title={t('git_log.open', { name: selectedProject.name })}
          aria-label={t('git_log.open', { name: selectedProject.name })}
          onclick={() => void openGitLog(selectedProject)}
        >
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
            <circle cx="3" cy="2.5" r="1.5" stroke="currentColor" />
            <circle cx="3" cy="9.5" r="1.5" stroke="currentColor" />
            <circle cx="9" cy="4" r="1.5" stroke="currentColor" />
            <path d="M3 4v4M9 5.5c0 2-3 1.5-6 2.5" stroke="currentColor" />
          </svg>
          {selectedProject.branch}
        </button>
      {/if}
    {/if}
    <span class="spacer"></span>
    <button
      type="button"
      disabled={!selectedProject || selectedProject.folderMissing}
      onclick={() => {
        if (selectedProject) newSession.open(selectedProject);
      }}
    >
      {t('sessions.new.open')}
    </button>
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
          accounts={usage.accounts}
          locale={shell.locale}
          refreshing={usage.refreshing}
          onRefresh={(account) => void usage.refresh(account)}
          {t}
        />
      </aside>
      <div class="rail-edge" aria-hidden="true"></div>
    {:else}
      <aside aria-label={t('projects.title')} style:flex-basis="{sidebarWidth}px">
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
            {conflicts}
            collapsed={collapsedProjects}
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

    <main class:empty={!sessions.selected && !overviewProject}>
      {#if sessions.selected}
        {@const session = sessions.selected}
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
                <input
                  class="new-name"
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
                  onclick={() => views.show(view)}
                >
                  {t(VIEW_TEXTS[view])}
                  {#if view === 'conversation' && views.conversationHasNews}
                    <span class="news" role="img" aria-label={t('views.news')}></span>
                  {/if}
                </button>
              {/each}
            </div>
          </div>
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
              onOpenFile={(path, place) => void file.open(path, session.projectPath, place)}
            />
            {#if views.view !== 'conversation'}
              {#key views.view}
                <div
                  class="other"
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
                      onOpenFile={(path, projectPath) => void file.open(path, projectPath)}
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
            {/if}
          </div>
        </div>
      {:else if overviewProject}
        {@const project = overviewProject}
        <div class="overview">
          <ProjectOverview
            {project}
            sessions={sessions.ofProject(project.path)}
            {overview}
            {conflicts}
            locale={shell.locale}
            {t}
            onOpenSession={(session) => void sessions.select(session.id)}
            onResume={(session) => void sessions.open({ kind: 'resume', project, session })}
            onNewSession={() => newSession.open(project)}
            onTimeline={() => void timeline.openProject(project)}
            onStashes={() => void stashes.open(project)}
            onGitLog={() => void openGitLog(project)}
          />
        </div>
      {:else}
        <div class="start">
          <div class="centered">
            <EmptyState title={t('console.empty.title')} hint={t('console.empty.hint')} />
          </div>
          <PluginUpdates {plugins} {t} />
        </div>
      {/if}
      {#if gitLog.project !== null}
        <div class="file" transition:slideFromRight={{ duration: 320 }}>
          <GitLog
            log={gitLog}
            remote={gitRemote}
            widths={gitLogWidths}
            split={gitLogSplit}
            locale={shell.locale}
            {t}
            onOpenFile={(path, projectPath) => void file.open(path, projectPath)}
          />
        </div>
      {/if}
      {#if file.path !== null}
        <div class="file" transition:slideFromRight={{ duration: 320 }}>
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

{#if favorites.shown}
  <FavoritesDialog {favorites} sessionId={sessions.selectedId} locale={shell.locale} {t} />
{/if}
{#if favorites.asking !== null}
  <ConfirmDialog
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
{#if accounts.shown}
  <AccountsDialog {accounts} {t} />
{/if}
{#if dictationSetup?.shown}
  <DictationSetupDialog state={dictationSetup} {t} />
{/if}
{#if linkSetup?.shown}
  <LinksDialog links={linkSetup} {t} />
{/if}
{#if sessions.closingId !== null}
  <ConfirmDialog
    text={t('sessions.close.confirm')}
    confirmLabel={t('sessions.close.yes')}
    cancelLabel={t('dialog.cancel')}
    onConfirm={() => void sessions.confirmClose()}
    onCancel={() => sessions.cancelClose()}
  />
{/if}
{#if sessions.quitRequest !== null}
  <ConfirmDialog
    text={t('app.quit.confirm', { count: `${sessions.quitRequest}` })}
    confirmLabel={t('app.quit.yes')}
    cancelLabel={t('dialog.cancel')}
    onConfirm={() => void sessions.confirmQuit()}
    onCancel={() => sessions.cancelQuit()}
  />
{/if}
{#if gitRemote.asking !== null}
  <ConfirmDialog
    text={t('git_log.remote.pull_at_work')}
    confirmLabel={t('git_log.remote.pull_yes')}
    cancelLabel={t('dialog.cancel')}
    onConfirm={() => void gitRemote.confirmPull()}
    onCancel={() => gitRemote.cancelPull()}
  />
{/if}

{#if gitRemote.push !== null}
  {@const { projectPath, preview } = gitRemote.push}
  <GitPushDialog
    {preview}
    loadCommit={(id) => gitRemote.loadCommit(projectPath, id)}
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
    gap: 14px;
    height: 44px;
    padding: 0 8px 0 10px;
    background: var(--color-surface-chrome);
    /* Moving the window must not mark the title's text. */
    user-select: none;
  }

  .wordmark {
    padding-right: 4px;
    font-size: 22px;
    font-style: italic;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: transparent;
    /* Two layers, both cut to the letters: a narrow streak of light that waits beyond the left edge,
       and Tower's colours underneath. */
    background:
      linear-gradient(
          100deg,
          transparent 44%,
          color-mix(in srgb, white 90%, transparent) 50%,
          transparent 56%
        )
        100% 0 / 250% 100% no-repeat,
      linear-gradient(
        90deg,
        var(--color-brand-primary),
        var(--color-brand-primary-end) 60%,
        var(--color-brand-highlight)
      );
    -webkit-background-clip: text;
    background-clip: text;
    filter: blur(0)
      drop-shadow(0 0 10px color-mix(in srgb, var(--color-brand-primary) 75%, transparent));
    /* Once, when the window opens: the name comes into focus out of a haze, its glow flares up and
       settles, and a streak of light runs across the letters. */
    animation:
      ignite 1100ms cubic-bezier(0.2, 0.8, 0.2, 1) 1 both,
      glint 900ms cubic-bezier(0.4, 0, 0.2, 1) 550ms 1 both;
  }

  @keyframes ignite {
    0% {
      opacity: 0;
      transform: translateX(-10px) skewX(-14deg);
      filter: blur(9px)
        drop-shadow(0 0 0 color-mix(in srgb, var(--color-brand-primary) 0%, transparent));
    }

    55% {
      opacity: 1;
      transform: none;
      filter: blur(0)
        drop-shadow(0 0 24px color-mix(in srgb, var(--color-brand-primary) 100%, transparent));
    }

    100% {
      opacity: 1;
      transform: none;
      filter: blur(0)
        drop-shadow(0 0 10px color-mix(in srgb, var(--color-brand-primary) 75%, transparent));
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
    font-size: 12px;
    color: var(--color-text-muted);
  }

  .spacer {
    flex: 1;
  }

  header button {
    height: 28px;
    padding: 0 12px;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 6px;
    cursor: pointer;
  }

  header .sidebar-toggle {
    display: grid;
    place-items: center;
    width: 30px;
    padding: 0;
  }

  header button:hover:not(:disabled) {
    color: var(--color-text-strong);
    border-color: var(--color-brand-primary);
  }

  header .branch {
    height: auto;
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: -4px;
    padding: 2px 9px;
    font-family: var(--font-code);
    font-size: 12px;
    color: var(--color-brand-secondary-end);
    background: none;
    border: 1px solid color-mix(in srgb, var(--color-brand-secondary-end) 40%, transparent);
    border-radius: 999px;
    cursor: pointer;
  }

  header .branch:hover:not(:disabled) {
    color: var(--color-brand-secondary-end);
    border-color: var(--color-brand-secondary-end);
    background: color-mix(in srgb, var(--color-brand-secondary-end) 15%, transparent);
  }

  header button:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }

  /* The band of Tower's colours under the header. It drifts very slowly. */
  .band {
    flex: none;
    height: 2px;
    background: linear-gradient(
      90deg,
      var(--color-brand-primary),
      var(--color-brand-primary-end),
      var(--color-brand-highlight),
      var(--color-brand-secondary-end),
      var(--color-brand-secondary),
      var(--color-brand-primary)
    );
    background-size: 200% 100%;
    box-shadow: 0 0 10px color-mix(in srgb, var(--color-brand-primary) 45%, transparent);
    animation: drift 45s linear infinite;
  }

  @keyframes drift {
    to {
      background-position: 200% 0;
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
    padding: 12px 8px;
    overflow-y: auto;
  }

  main {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .file {
    position: absolute;
    inset: 0;
    z-index: 10;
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
    gap: 18px;
    align-items: stretch;
    min-height: 42px;
    padding: 0 12px 0 18px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  .where {
    display: flex;
    gap: 7px;
    align-items: center;
    min-width: 0;
    font-size: 13px;
    color: var(--color-text-faint);
    white-space: nowrap;
  }

  .where strong {
    overflow: hidden;
    font-weight: 600;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
  }

  .new-name {
    width: 260px;
    min-width: 0;
    height: 26px;
    padding: 0 6px;
    font: inherit;
    font-weight: 600;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-brand-secondary);
    border-radius: 5px;
    outline: none;
  }

  .views {
    position: relative;
    flex: none;
    display: flex;
    gap: 2px;
    padding-left: 12px;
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
    padding: 0 13px;
    font: inherit;
    font-size: 13px;
    color: var(--color-text-muted);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .views button:hover {
    color: var(--color-text-strong);
  }

  .views button[aria-pressed='true'] {
    font-weight: 600;
    color: var(--color-text-strong);
  }

  .views button[aria-pressed='true']::after {
    content: '';
    position: absolute;
    inset: auto 8px -1px;
    height: 2px;
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border-radius: 2px;
    box-shadow: 0 0 10px var(--color-brand-primary);
  }

  /* Something new in the conversation while another view is shown. */
  .news {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: 5px;
    vertical-align: middle;
    background: var(--color-signal-your-turn);
    border-radius: 50%;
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
  .overview {
    height: 100%;
    overflow-y: auto;
  }

  main.empty {
    display: grid;
    place-items: center;
  }

  /* The start page: the hint that no session is chosen, below it the plugins. */
  .start {
    display: grid;
    gap: 28px;
    justify-items: center;
    width: min(520px, 100% - 48px);
    max-height: 100%;
    padding: 24px 0;
    overflow-y: auto;
  }

  .start > :global(section) {
    width: 100%;
  }

  .centered {
    max-width: 360px;
  }

  footer {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 18px;
    min-height: 26px;
    padding: 0 14px;
    font-family: var(--font-code);
    font-size: 11.5px;
    color: var(--color-text-muted);
    background: var(--color-surface-chrome);
    border-top: 1px solid var(--color-surface-line);
  }

  .version {
    display: flex;
    gap: 18px;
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
    gap: 18px;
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
