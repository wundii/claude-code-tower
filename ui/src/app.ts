// The window of Tower: everything it knows and shows, put together. It is loaded by main.ts
// once the first picture stands, because it brings most of the code with it.

import { mount } from 'svelte';
import App from './App.svelte';
import { AccountsState } from './lib/accounts.svelte';
import type { AppShell, Bridge, DictationError } from './lib/bridge';
import type { Translate } from './lib/i18n';
import { DictationState, dictationErrorText } from './lib/dictation.svelte';
import { DictationKeyState } from './lib/dictationKey.svelte';
import { DictationSendingState } from './lib/dictationSending.svelte';
import { DictationSetupState, setupProblemText } from './lib/dictationSetup.svelte';
import { favoriteErrorText, FavoritesState } from './lib/favorites.svelte';
import { bashChangesSwitch, KeptSwitch } from './lib/keptSwitch.svelte';
import { GameState } from './lib/game.svelte';
import { FileConflictsState } from './lib/fileConflicts.svelte';
import { drawMarkdown } from './lib/editor/drawMarkdown';
import { FileEditorState } from './lib/editor/fileEditor.svelte';
import { renameErrorText } from './lib/editor/renameText';
import { FileViewState, pdfErrorText, type PdfNews } from './lib/fileView.svelte';
import { GitLogState } from './lib/gitLog.svelte';
import { BranchFavoritesState } from './lib/branchFavorites.svelte';
import { GitRemoteState } from './lib/gitRemote.svelte';
import { GitLogWidths } from './lib/gitLogWidths.svelte';
import { GlobalSearchState, showPicked } from './lib/globalSearch.svelte';
import { SessionSearchState } from './lib/sessionSearch.svelte';
import { keptIn } from './lib/kept';
import { LanguageServersState } from './lib/languageServers.svelte';
import { ForgeLoginsState } from './lib/forgeLogins.svelte';
import { approveFailuresText, forgeErrorText } from './lib/forgeErrors';
import { mergeRequestNewsText } from './lib/mrNews';
import { MergeRequestsState } from './lib/mergeRequests.svelte';
import { LinkSetupState } from './lib/linkSetup.svelte';
import { SettingsState } from './lib/settings.svelte';
import { setLinkOpener, setPageOpener, watchLinkKey } from './lib/links';
import { MemoryState } from './lib/memory.svelte';
import { NewSessionState } from './lib/newSession.svelte';
import { projectErrorText } from './lib/projectErrors';
import { ProjectsState } from './lib/projects.svelte';
import { CollapsedProjectsState } from './lib/collapsedProjects.svelte';
import { TextSizeState } from './lib/textSize.svelte';
import { ProjectOverviewState } from './lib/projectOverview.svelte';
import { RecentSessionsState } from './lib/recentSessions.svelte';
import { ProjectSearchState } from './lib/projectSearch.svelte';
import { SessionFilesState } from './lib/sessionFiles.svelte';
import { SessionSourcesState, type SourceNews } from './lib/sessionSources.svelte';
import { SessionsState } from './lib/sessions.svelte';
import { SessionViewState } from './lib/sessionView.svelte';
import type { StartPart, StartState } from './lib/start.svelte';
import { ViewListWidthState } from './lib/viewListWidth.svelte';
import { StashesState } from './lib/stashes.svelte';
import { TerminalsState } from './lib/terminals.svelte';
import { createXtermScreen } from './lib/xtermScreen';
import { TimelineState } from './lib/timeline.svelte';
import { UpdateState } from './lib/update.svelte';
import { PluginUpdatesState } from './lib/pluginUpdates.svelte';
import { HookToolsState } from './lib/hookTools.svelte';
import { ClaudeUpdateState } from './lib/claudeUpdate.svelte';
import { DocumentFinder } from './lib/documentLinks';
import { WebSoundEngine } from './lib/soundEngine';
import { SoundDesk } from './lib/soundPlayer.svelte';
import { linesText, passageText } from './lib/editor/passage';
import { UsageState } from './lib/usage.svelte';
import { usageErrorText } from './lib/usageErrors';
import { ToastsState } from './lib/toasts.svelte';
import './styles/syntax.css';

/** What main.ts has ready when the window is put together. */
export interface AppStart {
  target: HTMLElement;
  bridge: Bridge;
  shell: AppShell;
  t: Translate;
  /** The board of the start, if there is one: it hears when one of its rows is read. */
  start: StartState | null;
}

/** Reads what the window needs first and draws it. Done when the window stands. */
export async function startApp({ target, bridge, shell, t, start }: AppStart) {
  // The window starts in the text size the user chose (spec 0018, M1).
  const kept = keptIn(window.localStorage);
  const textSize = new TextSizeState((factor) => bridge.setWindowZoom(factor), kept);

  /** Tells the board when one of its rows is read, however that went. */
  const row = <T>(part: StartPart, reading: Promise<T>): Promise<T> =>
    reading.finally(() => start?.ready(part));
  const toasts = new ToastsState();
  const projects = new ProjectsState(bridge, (error) =>
    toasts.show('error', projectErrorText(t, error)),
  );
  const game = new GameState(bridge, () => toasts.show('error', t('game.not_kept')));
  const sessions = new SessionsState(
    bridge,
    () => toasts.show('error', t('console.request.error')),
    kept,
    () => game.open(),
  );
  const terminals = new TerminalsState(bridge, createXtermScreen, (error) => {
    const failure = error as { kind?: string; reason?: string };
    toasts.show(
      'error',
      failure.kind === 'atWork'
        ? t('terminal.error.at_work')
        : t('terminal.error.not_started', { reason: failure.reason ?? failure.kind ?? '' }),
    );
  });
  // What the user holds to dictate and whether it is sent at once are the UI's own to keep.
  const dictationKey = new DictationKeyState(kept);
  const dictationSending = new DictationSendingState(kept);
  const dictationSetup = new DictationSetupState(
    bridge,
    (problem) => {
      if (problem === null) toasts.show('success', t('dictation.setup.model_ready'));
      else toasts.show('error', setupProblemText(t, problem));
    },
    dictationKey,
    dictationSending,
  );
  const dictation = new DictationState(
    bridge,
    (error) => {
      // Something is missing: the settings say what and help (spec 0022, E1).
      if ((error as DictationError).kind === 'notSetUp') settings.open('dictation');
      const text = dictationErrorText(t, error);
      if (text !== null) toasts.show('error', text);
    },
    (text, sessionId) => sessions.addToDraft(sessionId, text),
    dictationKey,
    dictationSending,
  );
  const usage = new UsageState(bridge, (account, error) =>
    toasts.show('error', usageErrorText(t, account, error)),
  );
  // What is known about the limits of a removed account goes with it.
  const accounts = new AccountsState(bridge, () => void usage.load());
  const plugins = new PluginUpdatesState(bridge);
  const settings = new SettingsState({
    plugins,
    accounts,
    dictation: dictationSetup,
    links: new LinkSetupState(bridge),
    forges: new ForgeLoginsState(bridge),
    code: new LanguageServersState(bridge),
    hooks: new HookToolsState(bridge),
  });
  const stashes = new StashesState(bridge);
  const timeline = new TimelineState(bridge);
  // The views of the shown session (spec 0019); its timeline is read apart from the dialog's.
  const sessionTimeline = new TimelineState(bridge);
  const views = new SessionViewState(sessions);
  const viewListWidth = new ViewListWidthState(kept);
  // A link of a conversation opens in the user's browser, a file in the program the desktop has
  // for it. A file may be gone, and the user should know.
  setLinkOpener(async (address) => {
    const opened = await bridge.openLink(address);
    if (!opened && address.startsWith('file:')) {
      toasts.show('error', t('links.error.file', { path: address }));
    }
  });
  // So does a page a session wrote, when the user asks for it at its tool line.
  setPageOpener((path) => void bridge.openPage(path));
  watchLinkKey(window, document.documentElement);

  const tellOfPdf = (news: PdfNews) => {
    if (news.saved) toasts.show('success', t('pdf.saved'));
    else toasts.show('error', pdfErrorText(t, news.error));
  };
  const file = new FileViewState(bridge, tellOfPdf);
  // What the editor cannot edit, the viewer shows; pictures and PDFs need no word about it.
  const ONLY_TO_SEE = {
    outside: 'editor.locked.outside',
    tooLarge: 'editor.locked.too_large',
    mixedLineEnds: 'editor.locked.line_ends',
    notText: null,
    missing: null,
  } as const;
  const NO_SERVER = {
    off: 'editor.server.off',
    incomplete: 'editor.server.incomplete',
    reading: 'editor.server.reading',
    unknown: 'editor.server.unknown',
  } as const;
  const editor = new FileEditorState(bridge, {
    onOnlyToSee: (path, projectPath, place, reason) => {
      const text = ONLY_TO_SEE[reason];
      if (text !== null) toasts.show('info', t(text));
      void file.open(path, projectPath, place);
    },
    onFailure: () => toasts.show('error', t('editor.error')),
    label: (path) => t('editor.text', { name: path.split('/').pop() ?? path }),
    draw: (target, text) => drawMarkdown(t, target, text),
    onNoName: (error) =>
      toasts.show('info', error ? renameErrorText(t, error) : t('editor.rename.none')),
    onNoServer: (why) => {
      const toSettings = { label: t('editor.server.settings'), run: () => settings.open('code') };
      toasts.show(
        'info',
        t(NO_SERVER[why]),
        // Where there is none, and where one only needs time, there is nothing to set up.
        why === 'unknown' || why === 'reading' ? undefined : toSettings,
      );
    },
    onRenamed: (old, now, undo) =>
      toasts.show('success', t('editor.rename.done', { old, new: now }), {
        label: t('editor.rename.undo'),
        run: undo,
      }),
    onToClaude: (passage, origin) => {
      const session = sessions.selected;
      if (!session) return;
      const name = passage.path.split('/').pop() ?? passage.path;
      const placeholder = sessions.composer.keep(
        session.id,
        passageText(passage, session.projectPath),
        (number) =>
          t('editor.to_claude.label', { name, number: `${number}`, lines: linesText(passage) }),
      );
      sessions.addToDraft(session.id, `${placeholder} `);
      // Over another view the message is out of sight.
      if (origin === 'conversation') sessions.begunId = session.id;
      else toasts.show('success', t('editor.to_claude.done'));
    },
    onRenameUndone: (error) => {
      if (error === null) toasts.show('success', t('editor.rename.undone'));
      else toasts.show('error', renameErrorText(t, error));
    },
  });
  const gitLog = new GitLogState(bridge);
  const mergeRequests = new MergeRequestsState(
    bridge,
    {
      onFailure: (error) => toasts.show('error', forgeErrorText(t, error)),
      onNeedsToken: () => settings.open('mergeRequests'),
      onApproveFailed: (failures) => toasts.show('error', approveFailuresText(t, failures)),
      onNews: (projectPath, news) =>
        toasts.show('info', mergeRequestNewsText(t, news), {
          label: t('mr.news.show'),
          run: () => void mergeRequests.showNews(projectPath, news),
        }),
    },
    kept,
  );
  const memory = new MemoryState(bridge);
  const update = new UpdateState(bridge);
  const search = new SessionSearchState();
  // A hit of the search over all sessions opens its session and, unless it is the title, the
  // search in that conversation at this hit.
  const globalSearch = new GlobalSearchState(bridge, (picked) => {
    void showPicked(picked, { projects, sessions, search }).catch(() =>
      toasts.show('error', t('search.all.error')),
    );
  });
  const favorites = new FavoritesState(
    bridge,
    { projects, sessions, views, untitled: t('sessions.untitled') },
    (error) => toasts.show('error', favoriteErrorText(t, error)),
  );
  const sessionFiles = new SessionFilesState(
    bridge,
    () => toasts.show('error', t('files.discard.error')),
    tellOfPdf,
  );
  const projectSearch = new ProjectSearchState(bridge, sessionFiles);
  const SOURCE_NEWS = {
    saved: ['success', 'sources.saved'],
    saveFailed: ['error', 'sources.save_error'],
    folderFailed: ['error', 'sources.folder_error'],
  } as const satisfies Record<SourceNews, unknown>;
  const sessionSources = new SessionSourcesState(bridge, (news) => {
    const [kind, text] = SOURCE_NEWS[news];
    toasts.show(kind, t(text));
  });
  const conflicts = new FileConflictsState(bridge);
  const overview = new ProjectOverviewState(bridge);
  const recentSessions = new RecentSessionsState(bridge);
  // Which projects of the side bar are collapsed is the UI's own to keep.
  const collapsedProjects = new CollapsedProjectsState(kept);
  // After a fetch, pull or push the log, the branch in the title bar and what differs in the
  // files of a session are read anew.
  const gitRemote = new GitRemoteState(bridge, {
    t,
    toast: (kind, text, action) => toasts.show(kind, text, action),
    isAtWork: (path) =>
      sessions.list.some((session) => session.projectPath === path && session.state === 'working'),
    onFetched: (path) => void mergeRequests.fetched(path),
    onChanged: (path) => {
      void projects.load();
      if (gitLog.project?.path === path) void gitLog.refresh();
      if (sessions.selected?.projectPath === path) void sessionFiles.refresh();
    },
    openLink: (address) => void bridge.openLink(address),
  });
  // What a session does to files shows when it stops working; then both ask the core again.
  bridge.onSessionChanged((session) => {
    void sessionFiles.sessionChanged(session);
    void sessionSources.sessionChanged(session);
    void conflicts.sessionChanged(session);
    void gitLog.sessionChanged(session);
    void gitRemote.sessionChanged(session);
  });
  bridge.onSessionClosed((sessionId) => void conflicts.sessionClosed(sessionId));
  // Something changed in a folder of the tree that is shown (spec 0043): it is read again.
  bridge.onProjectFilesChanged(() => void sessionFiles.refresh());
  await Promise.all([
    row('projects', projects.load()),
    row('sessions', sessions.load()),
    row('limits', usage.load()),
    row('conflicts', conflicts.load()),
    row('favorites', favorites.load()),
  ]);
  conflicts.remember(sessions.list);
  // Which links to merge requests can open in Tower; asks hosts, so not in the way of the start.
  void mergeRequests.loadHomes();

  const newSession = new NewSessionState(
    bridge,
    (choice) => {
      projects.select(choice.project.path);
      void sessions.open(choice);
    },
    kept,
    usage,
  );
  // The settings set the model new sessions start with; the dialog is made after them.
  settings.parts.newSession = newSession;

  return mount(App, {
    target,
    props: {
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
      branchFavorites: new BranchFavoritesState(kept),
      gitLogWidths: new GitLogWidths(kept),
      gitLogSplit: new KeptSwitch('git-log-split', false, kept),
      memory,
      update,
      plugins,
      claudeUpdate: new ClaudeUpdateState(bridge),
      documents: new DocumentFinder(bridge),
      search,
      globalSearch,
      favorites,
      game,
      overview,
      recentSessions,
      collapsedProjects,
      textSize,
      windowFrame: bridge,
      dictation,
      settings,
      bashChanges: bashChangesSwitch(kept),
      kept,
      sounds: {
        load: (path: string, folder: string | null) => bridge.loadAudio(path, folder),
        desk: new SoundDesk(new WebSoundEngine()),
      },
      saveDiagram: {
        svg: (svg: string, name: string) => bridge.saveDiagram(svg, name),
        picture: (png: Blob, name: string) => bridge.saveDiagramPicture(png, name),
      },
    },
  });
}
