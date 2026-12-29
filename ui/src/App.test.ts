import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import App from './App.svelte';
import { AccountsState } from './lib/accounts.svelte';
import { createExampleBridge, EXAMPLE_UPDATE, type Bridge } from './lib/bridge';
import { FileConflictsState } from './lib/fileConflicts.svelte';
import { FileEditorState } from './lib/editor/fileEditor.svelte';
import { FileViewState } from './lib/fileView.svelte';
import { GlobalSearchState, showPicked } from './lib/globalSearch.svelte';
import { FavoritesState } from './lib/favorites.svelte';
import { GameState } from './lib/game.svelte';
import { SessionSearchState } from './lib/sessionSearch.svelte';
import { createTranslate } from './lib/i18n';
import { MemoryState } from './lib/memory.svelte';
import { UpdateState } from './lib/update.svelte';
import { PluginUpdatesState } from './lib/pluginUpdates.svelte';
import { ClaudeUpdateState } from './lib/claudeUpdate.svelte';
import { NewSessionState } from './lib/newSession.svelte';
import { ProjectsState } from './lib/projects.svelte';
import { CollapsedProjectsState } from './lib/collapsedProjects.svelte';
import { TextSizeState } from './lib/textSize.svelte';
import { SessionViewState } from './lib/sessionView.svelte';
import { ViewListWidthState } from './lib/viewListWidth.svelte';
import { ProjectOverviewState } from './lib/projectOverview.svelte';
import { RecentSessionsState } from './lib/recentSessions.svelte';
import { ProjectSearchState } from './lib/projectSearch.svelte';
import { passes, SessionFilesState } from './lib/sessionFiles.svelte';
import { SessionSourcesState } from './lib/sessionSources.svelte';
import { SessionsState } from './lib/sessions.svelte';
import { StashesState } from './lib/stashes.svelte';
import { TimelineState } from './lib/timeline.svelte';
import { UsageState } from './lib/usage.svelte';
import { ToastsState } from './lib/toasts.svelte';
import { TerminalsState } from './lib/terminals.svelte';
import { GitLogState } from './lib/gitLog.svelte';
import { GitRemoteState } from './lib/gitRemote.svelte';
import { SettingsState } from './lib/settings.svelte';
import { fakeScreens } from './lib/terminals.testing';

/** `adjust` may change what the example bridge answers. */
async function props(adjust: (bridge: Bridge) => void = () => {}) {
  const bridge = createExampleBridge();
  adjust(bridge);
  const shell = await bridge.loadAppShell();
  const toasts = new ToastsState();
  const projects = new ProjectsState(bridge, () => {});
  await projects.load();

  const sessions = new SessionsState(bridge);
  await sessions.load();
  const newSession = new NewSessionState(bridge, (choice) => void sessions.open(choice));

  const usage = new UsageState(bridge);
  await usage.load();
  const accounts = new AccountsState(bridge);
  const stashes = new StashesState(bridge);
  const timeline = new TimelineState(bridge);
  const file = new FileViewState(bridge);
  const editor = new FileEditorState(bridge, {
    onOnlyToSee: () => {},
    onFailure: () => {},
    label: (path) => path,
    draw: () => () => {},
    onNoName: () => {},
    onNoServer: () => {},
    onRenamed: () => {},
    onRenameUndone: () => {},
    onToClaude: () => {},
  });
  const sessionFiles = new SessionFilesState(bridge);
  const projectSearch = new ProjectSearchState(bridge, sessionFiles, 0);
  const sessionSources = new SessionSourcesState(bridge);
  const conflicts = new FileConflictsState(bridge);
  await conflicts.load();
  const memory = new MemoryState(bridge);
  const update = new UpdateState(bridge);
  const plugins = new PluginUpdatesState(bridge);
  const search = new SessionSearchState();
  const globalSearch = new GlobalSearchState(
    bridge,
    (picked) => void showPicked(picked, { projects, sessions, search }),
    0,
  );
  const terminals = new TerminalsState(bridge, fakeScreens().create);
  const views = new SessionViewState(sessions);
  const favorites = new FavoritesState(bridge, { projects, sessions, views, untitled: 'Neu' });

  return {
    shell,
    projects,
    sessions,
    terminals,
    toasts,
    newSession,
    usage,
    settings: new SettingsState({ accounts }),
    stashes,
    timeline,
    sessionFiles,
    projectSearch,
    sessionSources,
    conflicts,
    file,
    editor,
    gitLog: new GitLogState(bridge),
    gitRemote: new GitRemoteState(bridge, {
      t: createTranslate(shell.texts),
      toast: (kind, text, action) => toasts.show(kind, text, action),
      isAtWork: () => false,
      onChanged: () => {},
      openLink: () => {},
    }),
    memory,
    update,
    plugins,
    claudeUpdate: new ClaudeUpdateState(bridge),
    search,
    globalSearch,
    overview: new ProjectOverviewState(bridge),
    recentSessions: new RecentSessionsState(bridge),
    collapsedProjects: new CollapsedProjectsState(),
    sessionTimeline: new TimelineState(bridge),
    views,
    favorites,
    game: new GameState(bridge),
    viewListWidth: new ViewListWidthState(),
    textSize: new TextSizeState(() => {}),
    windowFrame: bridge,
  };
}

describe('App', () => {
  it('opens a session from the board of the start page', async () => {
    const all = await props();
    render(App, { props: all });

    const board = await screen.findByRole('list', {
      name: createTranslate(all.shell.texts)('start_page.last'),
    });
    await fireEvent.click(within(board).getAllByRole('button')[0] as HTMLElement);

    await waitFor(() => expect(all.sessions.selected?.id).toBe('beispiel-2'));
  });

  it('shows the window in the language of the app shell', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);

    render(App, { props: all });

    expect(screen.getByLabelText(t('projects.title'))).toBeTruthy();
    expect(screen.getByText(t('console.empty.title'))).toBeTruthy();
  });

  it('shows the projects in the side bar', async () => {
    render(App, { props: await props() });

    expect(screen.getByText('claude-code-tower')).toBeTruthy();
  });

  it('adds a project from the menu next to the name', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });

    await fireEvent.click(screen.getByLabelText(t('app.menu')));
    await fireEvent.click(screen.getByText(t('projects.add')));

    expect(await screen.findAllByText('neues-projekt')).not.toHaveLength(0);
  });

  it('filters projects and sessions in the side bar, also in a collapsed project', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    const { projectPath } = all.sessions.list.find(
      (session) => session.title === 'Räum die Abhängigkeiten auf',
    )!;
    all.collapsedProjects.toggle(projectPath);
    render(App, { props: all });
    const bar = within(screen.getByLabelText(t('projects.title')));
    expect(bar.queryByText('Räum die Abhängigkeiten auf')).toBeNull();
    // The lens in the head of the list puts the field in the place of the heading.
    await fireEvent.click(bar.getByRole('button', { name: t('sidebar.filter.label') }));
    const field = bar.getByRole('searchbox', { name: t('sidebar.filter.label') });

    await fireEvent.input(field, { target: { value: 'räum' } });
    expect(bar.getByText('Räum die Abhängigkeiten auf')).toBeTruthy();
    expect(bar.queryByText('claude-code-tower')).toBeNull();

    await fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(all.sessions.selected?.title).toBe('Räum die Abhängigkeiten auf'));

    await fireEvent.input(field, { target: { value: 'gibt es nicht' } });
    expect(bar.getByText(t('sidebar.filter.none'))).toBeTruthy();

    await fireEvent.keyDown(field, { key: 'Escape' });
    expect(bar.getByText('claude-code-tower')).toBeTruthy();
    expect(bar.queryByText('Räum die Abhängigkeiten auf')).toBeNull();
  });

  it('opens the filter of the side bar with Ctrl+K and puts the cursor in it', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    const bar = within(screen.getByLabelText(t('projects.title')));
    expect(bar.queryByRole('searchbox')).toBeNull();

    await fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    const field = await bar.findByRole('searchbox', { name: t('sidebar.filter.label') });
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('opens the Git log from the branch in the title bar until another project is shown', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(screen.getByText('Räum die Abhängigkeiten auf'));
    const { path, name } = all.projects.list.find(
      (project) => project.path === all.sessions.selected?.projectPath,
    )!;

    await fireEvent.click(await screen.findByRole('button', { name: t('git_log.open', { name }) }));

    expect(await screen.findByRole('region', { name: t('git_log.title') })).toBeTruthy();
    expect(all.gitLog.project).toEqual({ path, name });

    const other = all.sessions.list.find((session) => session.projectPath !== path)!;
    await all.sessions.select(other.id);
    await waitFor(() => expect(all.gitLog.project).toBeNull());
  });

  it('closes the Git log again with a second click on the branch in the title bar', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(screen.getByText('Räum die Abhängigkeiten auf'));
    const { name } = all.projects.list.find(
      (project) => project.path === all.sessions.selected?.projectPath,
    )!;
    const branch = await screen.findByRole('button', { name: t('git_log.open', { name }) });

    await fireEvent.click(branch);
    await waitFor(() => expect(all.gitLog.project).not.toBeNull());
    expect(branch.getAttribute('aria-pressed')).toBe('true');

    await fireEvent.click(branch);
    await waitFor(() => expect(all.gitLog.project).toBeNull());
    expect(branch.getAttribute('aria-pressed')).toBe('false');
  });

  it('shows next to the branch first what to pull, then what to push, and starts either', async () => {
    const all = await props((bridge) => {
      bridge.gitDistance = async () => ({ toPull: 1, toPush: 2 });
    });
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    const titleBar = within(document.querySelector('header') as HTMLElement);
    const toPull = t('git_log.to_pull', { count: '1' });
    const toPush = t('git_log.to_push', { count: '2' });
    expect(titleBar.queryByRole('button', { name: toPush })).toBeNull();

    await fireEvent.click(screen.getByText('Welche Befehle hat das Makefile?'));

    const pull = await titleBar.findByRole('button', { name: toPull });
    const push = titleBar.getByRole('button', { name: toPush });
    expect(pull.compareDocumentPosition(push) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await fireEvent.click(push);
    await waitFor(() => expect(all.gitRemote.push?.preview.branch).toBe('main'));
    await fireEvent.click(pull);
    await waitFor(() =>
      expect(all.toasts.list.map((toast) => toast.text)).toContain(
        t('git_log.remote.pull_current', { branch: 'main' }),
      ),
    );
  });

  it('names in the title bar the project the right side belongs to, with its branch', async () => {
    const all = await props();
    render(App, { props: all });
    const titleBar = within(document.querySelector('header') as HTMLElement);
    expect(titleBar.queryByText('fb-dashboard')).toBeNull();

    await fireEvent.click(screen.getByText('Räum die Abhängigkeiten auf'));

    expect(await titleBar.findByText('fb-dashboard')).toBeTruthy();
    expect(titleBar.getByText('feature/usage')).toBeTruthy();
  });

  it('lets the user type a new name for the shown session above the console', async () => {
    const all = await props();
    render(App, { props: all });
    const t = createTranslate(all.shell.texts);
    await fireEvent.click(screen.getByText('Räum die Abhängigkeiten auf'));
    const place = within(document.querySelector('main .place') as HTMLElement);

    await fireEvent.dblClick(await place.findByText('Räum die Abhängigkeiten auf'));
    const field = place.getByLabelText(t('sessions.rename.field'));
    await fireEvent.input(field, { target: { value: 'Abhängigkeiten' } });
    await fireEvent.submit(field.closest('form')!);

    expect(await place.findByText('Abhängigkeiten')).toBeTruthy();
    expect(all.sessions.selected?.title).toBe('Abhängigkeiten');
  });

  it('shows the overview of a project in the place of the console when its name is clicked', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(screen.getByText('Welche Befehle hat das Makefile?'));

    await fireEvent.click(screen.getByText('fb-dashboard'));

    const overview = await screen.findByRole('region', {
      name: t('projects.overview.label', { name: 'fb-dashboard' }),
    });
    expect(within(overview).getByText('Richte das Linting ein')).toBeTruthy();
    expect(all.sessions.selectedId).toBeNull();
    const titleBar = within(document.querySelector('header') as HTMLElement);
    expect(titleBar.getByText('fb-dashboard')).toBeTruthy();
    expect(titleBar.queryByText(t('files.open'))).toBeNull();
  });

  it('opens a session from its card in the overview', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(screen.getByText('fb-dashboard'));
    const overview = await screen.findByRole('region', {
      name: t('projects.overview.label', { name: 'fb-dashboard' }),
    });

    await fireEvent.click(within(overview).getByText('Richte das Linting ein'));

    await waitFor(() => expect(all.sessions.selected?.title).toBe('Richte das Linting ein'));
    // The page is seen off first: the status turns, then the sheets sweep.
    await waitFor(() => expect(screen.queryByRole('region', { name: /fb-dashboard/ })).toBeNull(), {
      timeout: 3000,
    });
  });

  it('shows the overview of its project when the shown session is closed', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    const title = 'Grundgerüst für Tauri und Svelte';
    await fireEvent.click(screen.getByText(title));

    await fireEvent.click(screen.getByLabelText(t('sessions.menu', { title })));
    await fireEvent.click(screen.getByLabelText(t('sessions.close.label', { title })));

    expect(
      await screen.findByRole('region', {
        name: t('projects.overview.label', { name: 'claude-code-tower' }),
      }),
    ).toBeTruthy();
  });

  it('takes up an earlier session from the overview and shows it', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(screen.getByText('claude-code-tower'));
    const overview = await screen.findByRole('region', {
      name: t('projects.overview.label', { name: 'claude-code-tower' }),
    });

    await fireEvent.click(await within(overview).findByText('Projekte in der Seitenleiste'));

    await waitFor(() => expect(all.sessions.selected?.title).toBe('Projekte in der Seitenleiste'));
  });

  it('reads the changes of an overview once, not with every change of a session', async () => {
    const all = await props();
    const read = vi.spyOn(all.overview, 'show');
    render(App, { props: all });
    await fireEvent.click(screen.getByText('fb-dashboard'));
    await waitFor(() =>
      expect(read).toHaveBeenLastCalledWith(
        expect.objectContaining({ path: '/home/beispiel/Projekte/fb-dashboard' }),
      ),
    );
    const calls = read.mock.calls.length;

    await all.projects.load();
    await all.sessions.load();

    expect(read.mock.calls.length).toBe(calls);
  });

  it('counts the sessions by state in the footer', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);

    render(App, { props: all });

    expect(screen.getByText(t('footer.needs_you', { count: '2' }))).toBeTruthy();
    expect(screen.getByText(t('footer.your_turn', { count: '1' }))).toBeTruthy();
    expect(screen.getByText(t('footer.working', { count: '1' }))).toBeTruthy();
  });

  it('leaves a muted session out of the counts in the footer', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    const title = 'Richte das Linting ein';

    await fireEvent.click(screen.getByLabelText(t('sessions.menu', { title })));
    await fireEvent.click(screen.getByText(t('sessions.mute.on')));

    expect(await screen.findByText(t('footer.needs_you', { count: '1' }))).toBeTruthy();
  });

  it('opens the dialog for a new session from a project', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'claude-code-tower' })));
    await fireEvent.click(screen.getByLabelText(`${t('sessions.new.open')}: claude-code-tower`));

    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(await screen.findByText('Icon-Varianten zeichnen')).toBeTruthy();
  });

  it('shows the console of the session that is clicked', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    expect(screen.getByText(t('console.empty.title'))).toBeTruthy();

    await fireEvent.click(screen.getByText('Welche Befehle hat das Makefile?'));

    expect(await screen.findByText(/Das Makefile hat diese Befehle/)).toBeTruthy();
    expect(screen.queryByText(t('console.empty.title'))).toBeNull();
  });

  it('opens a fresh session from the dialog and shows its empty console', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'fb-dashboard' })));
    await fireEvent.click(screen.getByLabelText(`${t('sessions.new.open')}: fb-dashboard`));
    await fireEvent.click(await screen.findByText(t('sessions.new.fresh.title')));

    const sidebar = within(screen.getByLabelText(t('projects.title')));
    expect(await sidebar.findByText(t('sessions.untitled'))).toBeTruthy();
    const field = await screen.findByLabelText(t('console.composer.placeholder'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(field);
  });

  it('has the keyboard in the message after /clear, once the name is given or left', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await all.sessions.select('beispiel-1');

    for (const answer of ['sessions.cleared.skip', 'sessions.cleared.keep'] as const) {
      (document.activeElement as HTMLElement | null)?.blur();
      await all.sessions.send('/clear');
      await fireEvent.input(await screen.findByLabelText(t('sessions.rename.field')), {
        target: { value: 'Neuer Anlauf' },
      });
      await fireEvent.click(screen.getByRole('button', { name: t(answer) }));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(document.activeElement).toBe(screen.getByLabelText(t('console.composer.placeholder')));
    }
  });

  it('asks before closing a session Claude is working in', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });

    await fireEvent.click(
      screen.getByLabelText(t('sessions.menu', { title: 'Schreib Tests für die Projektliste' })),
    );
    await fireEvent.click(
      screen.getByLabelText(
        t('sessions.close.label', { title: 'Schreib Tests für die Projektliste' }),
      ),
    );
    expect(await screen.findByText(t('sessions.close.confirm'))).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: t('sessions.close.yes') }));

    await waitFor(() =>
      expect(screen.queryByText('Schreib Tests für die Projektliste')).toBeNull(),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('shows a toast above the window', async () => {
    const all = await props();

    render(App, { props: all });
    all.toasts.show('error', 'Etwas ging schief');

    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('opens the settings from the menu, the title bar and with Ctrl and the comma', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    const dialog = () => screen.queryByRole('dialog', { name: t('settings.title') });

    await fireEvent.click(screen.getByLabelText(t('app.menu')));
    await fireEvent.click(screen.getByRole('menuitem', { name: t('settings.title') }));
    expect(dialog()).not.toBeNull();
    await fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(dialog()).toBeNull());

    await fireEvent.click(screen.getByRole('button', { name: t('settings.title') }));
    expect(dialog()).not.toBeNull();
    await fireEvent.click(screen.getByLabelText(t('dialog.close')));
    await waitFor(() => expect(dialog()).toBeNull());

    await fireEvent.keyDown(window, { key: ',', ctrlKey: true });
    expect(dialog()).not.toBeNull();
  });

  it('says at its name that it was built for development', async () => {
    const all = await props();

    render(App, { props: { ...all, shell: { ...all.shell, development: true } } });

    expect(screen.getByText(all.shell.texts['app.development'] ?? '')).toBeTruthy();
  });

  it('says nothing at its name when it was built for use', async () => {
    const all = await props();

    render(App, { props: all });

    expect(screen.queryByText('dev.')).toBeNull();
  });

  it('shows the version from the app shell', async () => {
    const all = await props();

    render(App, { props: { ...all, shell: { ...all.shell, version: '9.8.7' } } });

    expect(screen.getByText('Version 9.8.7')).toBeTruthy();
  });

  it('shows the usage of the account below the projects', async () => {
    render(App, { props: await props() });

    expect(screen.getAllByRole('meter')).toHaveLength(2);
  });

  it('opens the stashes of a project from its menu', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'fb-dashboard' })));
    await fireEvent.click(screen.getByText(t('stashes.open', { count: '2' })));

    expect(
      await screen.findByRole('dialog', { name: t('stashes.title', { name: 'fb-dashboard' }) }),
    ).toBeTruthy();
  });

  it('shows the views of the selected session as tabs and names the shown one', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(await screen.findByText('Welche Befehle hat das Makefile?'));
    const tabs = within(screen.getByRole('group', { name: t('views.label') }));
    expect(
      tabs.getByRole('button', { name: t('views.conversation') }).getAttribute('aria-pressed'),
    ).toBe('true');

    await fireEvent.click(tabs.getByRole('button', { name: t('timeline.open') }));

    expect(
      tabs.getByRole('button', { name: t('timeline.open') }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(await screen.findByRole('region', { name: t('timeline.open') })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('counts at the tab of the files what is not committed, with the conversation shown', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(await screen.findByText('Welche Befehle hat das Makefile?'));
    const listed = await createExampleBridge().loadSessionFiles(all.sessions.selectedId!);
    const count = (listed?.files ?? []).filter((file) => passes(file, 'uncommitted')).length;
    const tabs = within(screen.getByRole('group', { name: t('views.label') }));
    const files = tabs.getByRole('button', { name: t('files.open') });

    expect(count).toBeGreaterThan(0);
    await waitFor(() =>
      expect(document.getElementById(files.getAttribute('aria-describedby')!)?.textContent).toBe(
        t('views.uncommitted', { count: `${count}` }),
      ),
    );
    expect(files.querySelector('.count')?.textContent).toBe(`${count}`);
    expect(
      tabs.getByRole('button', { name: t('views.conversation') }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('shows the command of a change of the timeline in the commands', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(await screen.findByText('Welche Befehle hat das Makefile?'));
    const tabs = within(screen.getByRole('group', { name: t('views.label') }));
    await fireEvent.click(tabs.getByRole('button', { name: t('timeline.open') }));

    await fireEvent.click(await screen.findByText('docs/befehle'));
    await fireEvent.click(screen.getByRole('button', { name: t('views.show_command') }));

    expect(all.sessions.toolCallId).toBe('t3');
    expect(
      tabs.getByRole('button', { name: t('views.commands') }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('starts another session with its conversation', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(await screen.findByText('Welche Befehle hat das Makefile?'));
    const tabs = () => within(screen.getByRole('group', { name: t('views.label') }));
    await fireEvent.click(tabs().getByRole('button', { name: t('files.open') }));

    await fireEvent.click(await screen.findByText('Richte das Linting ein'));

    await waitFor(() =>
      expect(
        tabs()
          .getByRole('button', { name: t('views.conversation') })
          .getAttribute('aria-pressed'),
      ).toBe('true'),
    );
  });

  it('shows a file of the timeline in the files', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(await screen.findByText('Welche Befehle hat das Makefile?'));
    const tabs = within(screen.getByRole('group', { name: t('views.label') }));
    await fireEvent.click(tabs.getByRole('button', { name: t('timeline.open') }));
    const timeline = within(await screen.findByRole('region', { name: t('timeline.open') }));

    await fireEvent.click(await timeline.findByText('README.md', { selector: '.subject' }));
    await fireEvent.click(await timeline.findByRole('button', { name: t('views.show_in_files') }));

    expect(tabs.getByRole('button', { name: t('files.open') }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(all.sessionFiles.selectedPath).toBe(
      '/home/beispiel/Projekte/claude-code-tower/README.md',
    );
  });

  it('says in the footer that a newer version is available', async () => {
    const all = await props();
    all.update.found = {
      kind: 'available',
      version: '9.9.9',
      url: 'https://github.com/x',
      install: null,
      notes: [],
      moreNotes: false,
    };

    const { container } = render(App, { props: all });

    const t = createTranslate(all.shell.texts);
    const footer = within(container.querySelector('footer')!);
    expect(footer.getByText(t('footer.update_available', { version: '9.9.9' }))).toBeTruthy();
    // The start page reports it too, and leads to what is new.
    expect(screen.getByRole('button', { name: t('footer.update_news') })).toBeTruthy();
  });

  it('looks for a newer version on a click on its own and opens what is new', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    vi.spyOn(all.update, 'ask').mockImplementation(async () => (all.update.found = EXAMPLE_UPDATE));

    await fireEvent.click(screen.getByTitle(t('footer.update_ask')));

    expect(
      await screen.findByRole('dialog', { name: t('footer.update_title', { version: '0.6.0' }) }),
    ).toBeTruthy();
  });

  it('says next to the version that it is being checked and then that it is the newest', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    const version = screen.getByTitle(t('footer.update_ask'));

    all.update.asking = true;
    await tick();
    const during = version.textContent;
    all.update.asking = false;
    all.update.found = { kind: 'current' };
    await tick();

    expect(during).toContain(t('footer.update_checking'));
    expect(version.textContent).toContain(t('footer.update_current'));
    expect(version.textContent).not.toContain(t('footer.update_checking'));
  });

  it('says it when the user asked for a newer version and nothing could be found out', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });

    await fireEvent.click(screen.getByTitle(t('footer.update_ask')));

    expect(await screen.findByText(t('footer.update_unknown'))).toBeTruthy();
  });

  it('shows in the footer how much memory Tower uses', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);

    render(App, { props: all });

    expect(await screen.findByText(t('footer.memory', { megabytes: '184' }))).toBeTruthy();
  });

  it('moves the window when the mouse goes down on the title bar, not on its buttons', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    const startWindowDrag = vi.fn();
    render(App, { props: { ...all, windowFrame: { ...all.windowFrame, startWindowDrag } } });

    await fireEvent.mouseDown(screen.getByRole('button', { name: t('settings.title') }));
    expect(startWindowDrag).not.toHaveBeenCalled();

    await fireEvent.mouseDown(screen.getByText('Tower'));
    expect(startWindowDrag).toHaveBeenCalledOnce();
  });

  it('closes the window from the title bar', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    const closeWindow = vi.fn();
    render(App, { props: { ...all, windowFrame: { ...all.windowFrame, closeWindow } } });

    await fireEvent.click(screen.getByLabelText(t('window.close')));

    expect(closeWindow).toHaveBeenCalledOnce();
  });
  it('searches the project with Ctrl+F in the files and nowhere else', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(screen.getByText('Welche Befehle hat das Makefile?'));
    await fireEvent.keyDown(window, { key: 'f', ctrlKey: true });
    expect(all.projectSearch.shown).toBe(false);
    all.search.close();

    all.views.show('files');
    await screen.findByRole('region', { name: t('files.open') });
    await fireEvent.keyDown(window, { key: 'f', ctrlKey: true });

    expect(await screen.findByRole('dialog', { name: t('search.project.title') })).toBeTruthy();
  });

  it('shows the files of the selected session and from there one of them', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(await screen.findByText('Welche Befehle hat das Makefile?'));
    const tabs = within(screen.getByRole('group', { name: t('views.label') }));

    await fireEvent.click(tabs.getByRole('button', { name: t('files.open') }));
    const files = within(await screen.findByRole('region', { name: t('files.open') }));
    await fireEvent.click(await files.findByRole('button', { name: t('files.edit') }));

    const editor = await screen.findByRole('region', { name: /README\.md$/ });
    expect(all.editor.origin).toBe('files');
    // What lies under it is out of reach, and it stays with its view.
    expect(editor.closest('.shown')!.querySelector('.other')!.hasAttribute('inert')).toBe(true);
    await fireEvent.click(tabs.getByRole('button', { name: t('views.conversation') }));
    await waitFor(() => expect(screen.queryByRole('region', { name: /README\.md$/ })).toBeNull());
    await fireEvent.click(tabs.getByRole('button', { name: t('files.open') }));
    await screen.findByRole('region', { name: /README\.md$/ });

    const refresh = vi.spyOn(all.sessionFiles, 'refresh');
    await all.editor.close();
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('opens a file of the Git log over it, and closes it with the log', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await fireEvent.click(screen.getByText('Welche Befehle hat das Makefile?'));
    const { path, name } = all.projects.list.find(
      (project) => project.path === all.sessions.selected?.projectPath,
    )!;
    await all.gitLog.show({ path, name });
    const log = within(await screen.findByRole('region', { name: t('git_log.title') }));
    await fireEvent.click(await log.findByText('project.rs'));
    await fireEvent.click(await log.findByRole('button', { name: t('files.edit') }));

    const editor = await screen.findByRole('region', {
      name: `${path}/crates/tower-core/src/project.rs`,
    });
    expect(all.editor.origin).toBe('gitLog');
    // Escape belongs to the editor, then to the diff, then to the log.
    await fireEvent.keyDown(editor, { key: 'Escape' });
    expect(all.editor.shown).toBe(false);
    expect(all.gitLog.open).not.toBeNull();

    await all.editor.open(`${path}/a.rs`, path, null, 'gitLog');
    all.gitLog.close();
    await waitFor(() => expect(all.editor.shown).toBe(false));
  });

  it('opens the search over all sessions from the menu and with Ctrl+Shift+F', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });

    await fireEvent.click(screen.getByRole('button', { name: t('app.menu') }));
    await fireEvent.click(screen.getByRole('menuitem', { name: t('search.all.title') }));
    expect(await screen.findByRole('dialog', { name: t('search.all.title') })).toBeTruthy();

    await fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await fireEvent.keyDown(window, { key: 'F', ctrlKey: true, shiftKey: true });
    expect(await screen.findByRole('dialog', { name: t('search.all.title') })).toBeTruthy();
  });

  it('opens the session of a hit of the search, with the search in its conversation', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    all.globalSearch.open();
    const dialog = await screen.findByRole('dialog', { name: t('search.all.title') });
    await fireEvent.input(within(dialog).getByLabelText(t('search.all.field')), {
      target: { value: 'limit' },
    });

    await fireEvent.click(await within(dialog).findByText(/soll das/));

    await waitFor(() => expect(all.sessions.selectedId).toBe('beispiel-limits'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(all.projects.selectedPath).toBe('/home/beispiel/Projekte/fb-dashboard');
    const field = (await screen.findByLabelText(t('search.session.field'))) as HTMLInputElement;
    expect(field.value).toBe('limit');
  });

  it('keeps an answer, finds it in the dialog and leads back to it', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await all.sessions.select('beispiel-1');
    const star = (await screen.findAllByRole('button', { name: t('favorites.keep') })).at(-1)!;
    const answer = star.parentElement!.textContent;

    await fireEvent.click(star);
    await waitFor(() => expect(star.getAttribute('aria-pressed')).toBe('true'));
    await all.sessions.select('beispiel-2');

    await fireEvent.click(screen.getByLabelText(t('app.menu')));
    await fireEvent.click(screen.getByRole('menuitem', { name: t('favorites.title') }));
    const dialog = await screen.findByRole('dialog', { name: t('favorites.title') });
    expect(answer).toContain(
      within(dialog).getAllByRole('listitem')[0]!.querySelector('.line')!.textContent,
    );

    await fireEvent.click(within(dialog).getByText(t('favorites.show')));

    await waitFor(() => expect(all.sessions.selectedId).toBe('beispiel-1'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.querySelector('.entry.assistant.arrived')).toBeTruthy());
    expect(all.favorites.wanted).toBeNull();
  });

  it('lists the favorites of the session in its view and asks before it removes one', async () => {
    const all = await props();
    const t = createTranslate(all.shell.texts);
    render(App, { props: all });
    await all.sessions.select('beispiel-2');
    await all.favorites.toggle('beispiel-1', 'Aus einer anderen Session');
    await all.favorites.toggle('beispiel-2', '## Merken\n\nDas **hier**.');

    await fireEvent.click(screen.getByRole('button', { name: t('favorites.title') }));
    const view = within(await screen.findByRole('region', { name: t('favorites.title') }));
    expect(view.getAllByRole('listitem')).toHaveLength(1);
    expect(view.getByRole('heading', { name: 'Merken' })).toBeTruthy();

    await fireEvent.click(view.getByRole('button', { name: t('favorites.remove') }));
    const question = within(await screen.findByRole('alertdialog'));
    expect(all.favorites.list).toHaveLength(2);
    await fireEvent.click(question.getByRole('button', { name: t('favorites.remove') }));

    expect(await view.findByText(t('favorites.empty_session'))).toBeTruthy();
    expect(all.favorites.list).toHaveLength(1);
  });
});
