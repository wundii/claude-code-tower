import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ProjectOverview from './ProjectOverview.svelte';
import { createExampleBridge } from './bridge';
import type { Bridge, Project, RemoteDistance } from './bridge';
import { FileConflictsState } from './fileConflicts.svelte';
import { createTranslate } from './i18n';
import { ProjectOverviewState } from './projectOverview.svelte';
import { SessionsState } from './sessions.svelte';

async function show(
  name: string,
  bridge: Bridge = createExampleBridge(),
  more: { distance?: RemoteDistance } = {},
) {
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const project = (await bridge.listProjects()).find((candidate) => candidate.name === name);
  if (!project) throw new Error(`no example project ${name}`);
  const sessions = new SessionsState(bridge);
  await sessions.load();
  const conflicts = new FileConflictsState(bridge);
  await conflicts.load();
  const overview = new ProjectOverviewState(bridge);
  await overview.show(project);
  const on = {
    onOpenSession: vi.fn(),
    onSendSuggestion: vi.fn(),
    onResume: vi.fn(),
    onNewSession: vi.fn(),
    onTimeline: vi.fn(),
    onStashes: vi.fn(),
    onGitLog: vi.fn(),
    onOpenReview: vi.fn(),
    onMergeRequests: vi.fn(),
    onPull: vi.fn(),
    onPush: vi.fn(),
    onFetch: vi.fn(),
    onOpenFolder: vi.fn(),
    onOpenTerminal: vi.fn(),
  };

  render(ProjectOverview, {
    props: {
      project,
      sessions: sessions.ofProject(project.path),
      overview,
      conflicts,
      requests: await bridge.mergeRequestMarks(project.path),
      forge: (await bridge.mergeRequestBadge(project.path)) !== null,
      distance: more.distance,
      locale: shell.locale,
      t,
      ...on,
    },
  });

  return { t, project, on, locale: shell.locale };
}

describe('ProjectOverview', () => {
  it('names the project with its branch and its folder', async () => {
    const { t } = await show('fb-dashboard');

    const overview = screen.getByRole('region', {
      name: t('projects.overview.label', { name: 'fb-dashboard' }),
    });
    expect(within(overview).getByRole('heading', { level: 2 }).textContent).toBe('fb-dashboard');
    expect(within(overview).getByText('feature/usage')).toBeTruthy();
    expect(within(overview).getByText('/home/beispiel/Projekte/fb-dashboard')).toBeTruthy();
  });

  it('opens the timeline, a new session and the folder from its head', async () => {
    const { t, on } = await show('fb-dashboard');

    await fireEvent.click(screen.getByLabelText(t('projects.open_folder')));
    await fireEvent.click(screen.getByLabelText(t('projects.open_terminal')));
    expect(on.onOpenFolder).toHaveBeenCalledOnce();
    expect(on.onOpenTerminal).toHaveBeenCalledOnce();

    await fireEvent.click(screen.getByLabelText(t('stashes.open', { count: '2' })));
    await fireEvent.click(screen.getByText(t('timeline.open')));
    await fireEvent.click(screen.getByText(t('sessions.new.open')));

    expect(on.onStashes).toHaveBeenCalledOnce();
    expect(on.onTimeline).toHaveBeenCalledOnce();
    expect(on.onNewSession).toHaveBeenCalledOnce();
  });

  it('does not offer stashes a project does not have', async () => {
    const { t } = await show('claude-code-tower');

    expect(screen.queryByLabelText(t('stashes.open', { count: '0' }))).toBeNull();
  });

  it('tells what there is to pull and to push, and does it', async () => {
    const { t, on } = await show('claude-code-tower', createExampleBridge(), {
      distance: { toPull: 2, toPush: 1 },
    });

    expect(screen.getByText(t('projects.overview.to_pull', { count: '2' }))).toBeTruthy();
    expect(screen.getByText(t('projects.overview.to_push', { count: '1' }))).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: t('git_log.remote.pull') }));
    await fireEvent.click(screen.getByRole('button', { name: t('git_log.remote.push') }));

    expect(on.onPull).toHaveBeenCalledOnce();
    expect(on.onPush).toHaveBeenCalledOnce();
    expect(screen.queryByText(t('git_log.remote.fetch'))).toBeNull();
  });

  it('offers to fetch when nothing is to pull or push, and leads to the merge requests', async () => {
    const { t, on } = await show('claude-code-tower');

    await fireEvent.click(screen.getByText(t('git_log.remote.fetch')));
    await fireEvent.click(screen.getByLabelText(t('mr.open', { name: 'claude-code-tower' })));

    expect(on.onFetch).toHaveBeenCalledOnce();
    expect(on.onMergeRequests).toHaveBeenCalledOnce();
  });

  it('lists first what waits for the user, in the order of the side bar', async () => {
    const { t } = await show('fb-dashboard');

    const notes = [...document.querySelectorAll('.note')];
    expect(notes.map((note) => note.querySelector('.name')?.textContent?.trim())).toEqual([
      'Aktualisiere die Abhängigkeiten',
      'Richte das Linting ein',
    ]);
    expect(notes[0]?.classList.contains('needsYou')).toBe(true);
    expect(notes[0]?.textContent).toContain(t('projects.overview.answer_wanted'));
    expect(screen.getByText(t('projects.overview.waiting')).textContent).toContain('2');
  });

  it('puts a muted session under those at rest, with its mark and without its colour', async () => {
    const { t } = await show('fb-dashboard');

    const row = screen.getByText('Räum die Abhängigkeiten auf').closest('button') as HTMLElement;
    expect(row.closest('.note')).toBeNull();
    expect(row.closest('li')?.classList.contains('muted')).toBe(true);
    expect(within(row).getByLabelText(t('sessions.mute.mark'))).toBeTruthy();
  });

  it('lists the sessions at work with what they have been doing, and marks a pinned one', async () => {
    const { t } = await show('claude-code-tower');

    const row = screen.getByText('Schreib Tests für die Projektliste').closest('button')!;
    expect(row.closest('li')?.classList.contains('working')).toBe(true);
    expect(within(row).getByLabelText(t('sessions.pin.mark'))).toBeTruthy();
    expect(row.textContent).toContain(t('projects.overview.changed_files', { count: '2' }));
  });

  it('shows what Claude Code suggests and sends it from the note', async () => {
    const { t, on } = await show('claude-code-tower');

    expect(
      screen.getByText(t('projects.overview.suggestion', { text: 'Starte die App mit make dev' })),
    ).toBeTruthy();
    await fireEvent.click(screen.getByText(t('projects.overview.send_suggestion')));

    expect(on.onSendSuggestion).toHaveBeenCalledWith(expect.objectContaining({ id: 'beispiel-1' }));
  });

  it('lists a merge request that waits for the user and opens its review', async () => {
    const { t, on } = await show('claude-code-tower');

    const note = document.querySelector('.note.request') as HTMLElement;
    expect(note.textContent).toContain('!482');
    expect(within(note).getByText(t('mr.review.to_review'))).toBeTruthy();
    await fireEvent.click(within(note).getByText(t('projects.overview.review')));

    expect(on.onOpenReview).toHaveBeenCalledWith(482);
  });

  it('says that nothing waits when no session and no merge request does', async () => {
    const bridge = createExampleBridge();
    const sessions = (await bridge.listSessions()).map((session) => ({
      ...session,
      state: 'resting' as const,
    }));
    const { t } = await show('fb-dashboard', { ...bridge, listSessions: async () => sessions });

    expect(screen.getByText(t('projects.overview.nothing_waits'))).toBeTruthy();
    expect(screen.getByText(t('projects.overview.waiting')).textContent).toContain('0');
  });

  it('tells when a session at rest was last active', async () => {
    await show('claude-code-tower');

    const row = screen.getByText('Grundgerüst für Tauri und Svelte').closest('button')!;

    expect(row.querySelector('time')?.getAttribute('title')).toMatch(/Zuletzt aktiv .*2026/);
  });

  it('shows the model, how full the context is and the cost of a session', async () => {
    const bridge = createExampleBridge();
    const sessions = await bridge.listSessions();
    const withFigures = sessions.map((session) =>
      session.id === 'beispiel-1'
        ? {
            ...session,
            state: 'working' as const,
            details: {
              ...session.details,
              model: 'claude-fable-5-2',
              contextTokens: 164_000,
              contextWindow: 200_000,
              costMilliUsd: 1840,
            },
          }
        : session,
    );
    const { t, locale } = await show('claude-code-tower', {
      ...bridge,
      listSessions: async () => withFigures,
    });

    const row = screen.getByText('Welche Befehle hat das Makefile?').closest('button')!;
    expect(row.textContent).toContain('Fable 5.2');
    const context = within(row).getByText(t('console.details.context', { percent: '82' }));
    expect(context.classList.contains('high')).toBe(true);
    const cost = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(1.84);
    // The amount holds a no-break space, so it is compared as it stands.
    expect(row.querySelector('.cost')?.textContent).toBe(cost);
  });

  it('opens the session whose name or row is clicked', async () => {
    const { on } = await show('fb-dashboard');

    await fireEvent.click(screen.getByText('Richte das Linting ein'));

    await fireEvent.click(screen.getByText('Räum die Abhängigkeiten auf'));

    expect(on.onOpenSession).toHaveBeenCalledWith(expect.objectContaining({ id: 'beispiel-5' }));
    expect(on.onOpenSession).toHaveBeenCalledTimes(2);
  });

  it('says that a project has no session yet', async () => {
    const bridge = createExampleBridge();
    const { t } = await show('claude-code-tower', { ...bridge, listSessions: async () => [] });

    expect(screen.getByText(t('projects.overview.no_sessions'))).toBeTruthy();
  });

  it('says that nothing can be started where the folder is gone, and offers nothing to', async () => {
    const { t } = await show('altes-experiment');

    expect(screen.getByText(t('projects.folder_missing'))).toBeTruthy();
    expect(screen.getByText(t('projects.overview.folder_missing'))).toBeTruthy();
    expect(screen.queryByText(t('sessions.new.open'))).toBeNull();
    expect(screen.queryByText(t('projects.overview.changes'))).toBeNull();
    expect(screen.queryByText(t('sessions.new.resume.title'))).toBeNull();
  });

  it('lists the latest changes with their kind, what they changed and the session', async () => {
    const { t, project } = await show('claude-code-tower');
    const changes = await createExampleBridge().loadProjectTimeline(project.path);
    const newest = changes.at(-1);
    if (!newest) throw new Error('the example project has no changes');

    const rows = [...document.querySelectorAll('.change')];
    expect(rows.length).toBe(Math.min(changes.length, 8));
    expect(rows[0]?.querySelector('.subject')?.getAttribute('title')).toBe(newest.event.subject);
    expect(rows[0]?.getAttribute('title')).toBe(newest.sessionTitle ?? t('sessions.untitled'));
  });

  it('says that a project has no changes and no earlier sessions', async () => {
    const { t } = await show('fb-dashboard');

    expect(screen.getByText(t('projects.overview.no_changes'))).toBeTruthy();
    expect(screen.getByText(t('sessions.new.resume.empty'))).toBeTruthy();
  });

  it('takes up the earlier session that is clicked, but not one that runs outside Tower', async () => {
    const { t, on } = await show('claude-code-tower');

    await fireEvent.click(screen.getByText('Projekte in der Seitenleiste'));
    const outside = screen.getByText('Icon-Varianten zeichnen').closest('button');
    await fireEvent.click(outside as HTMLElement);

    expect(on.onResume).toHaveBeenCalledOnce();
    expect(on.onResume).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Projekte in der Seitenleiste' }),
    );
    expect(outside?.disabled).toBe(true);
    expect(
      within(outside as HTMLElement).getByText(t('sessions.new.running_outside')),
    ).toBeTruthy();
  });

  it('says so while the changes and earlier sessions are on their way', async () => {
    const bridge = createExampleBridge();
    const shell = await bridge.loadAppShell();
    const t = createTranslate(shell.texts);
    const project = (await bridge.listProjects())[0] as Project;
    const overview = new ProjectOverviewState({
      ...bridge,
      loadProjectTimeline: () => new Promise(() => {}),
    });
    void overview.show(project);

    render(ProjectOverview, {
      props: {
        project,
        sessions: [],
        overview,
        conflicts: new FileConflictsState(bridge),
        locale: shell.locale,
        t,
        onOpenSession: vi.fn(),
        onSendSuggestion: vi.fn(),
        onResume: vi.fn(),
        onNewSession: vi.fn(),
        onTimeline: vi.fn(),
        onStashes: vi.fn(),
        onGitLog: vi.fn(),
        onOpenReview: vi.fn(),
        onMergeRequests: vi.fn(),
        onPull: vi.fn(),
        onPush: vi.fn(),
        onFetch: vi.fn(),
        onOpenFolder: vi.fn(),
        onOpenTerminal: vi.fn(),
      },
    });

    expect(screen.getAllByText(t('projects.overview.loading'))).toHaveLength(2);
  });
});
