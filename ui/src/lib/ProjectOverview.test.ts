import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ProjectOverview from './ProjectOverview.svelte';
import { createExampleBridge } from './bridge';
import type { Bridge, Project, RecentSession, RemoteDistance } from './bridge';
import { FileConflictsState } from './fileConflicts.svelte';
import { createTranslate } from './i18n';
import { ProjectOverviewState } from './projectOverview.svelte';
import { SessionsState } from './sessions.svelte';

async function show(
  name: string,
  bridge: Bridge = createExampleBridge(),
  more: { distance?: RemoteDistance; recent?: RecentSession[]; now?: Date } = {},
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
      recent: more.recent,
      now: more.now ?? new Date(),
      locale: shell.locale,
      t,
      ...on,
    },
  });

  return { t, project, on, locale: shell.locale };
}

/** The row of the board that holds this name. */
function rowOf(title: string): HTMLElement {
  return screen.getByRole('button', { name: title }).closest('li') as HTMLElement;
}

/** The names on the board, from the top. */
function names(): (string | undefined)[] {
  return [...document.querySelectorAll('.name')].map((name) => name.textContent?.trim());
}

/** What the status of a row says. */
function statusOf(row: HTMLElement): string | null | undefined {
  return row.querySelector('.gate .spoken')?.textContent;
}

describe('ProjectOverview', () => {
  it('names the project with its branch and its folder', async () => {
    const { t } = await show('fb-dashboard');

    const overview = screen.getByRole('region', {
      name: t('projects.overview.label', { name: 'fb-dashboard' }),
    });
    expect(within(overview).getByRole('heading', { level: 2, name: 'fb-dashboard' })).toBeTruthy();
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

  it('puts on top what needs the user, then what is ready, each with its status', async () => {
    const { t, on } = await show('fb-dashboard');

    expect(names().slice(0, 2)).toEqual([
      'Aktualisiere die Abhängigkeiten',
      'Richte das Linting ein',
    ]);
    const row = rowOf('Aktualisiere die Abhängigkeiten');
    expect(statusOf(row)).toBe(t('start_page.status.needs_you'));
    expect(row.textContent).toContain(t('projects.overview.answer_wanted'));
    await fireEvent.click(within(row).getByText(t('console.question.submit')));
    expect(on.onOpenSession).toHaveBeenCalledOnce();
  });

  it('puts a muted session below the others, with its mark and without a colour', async () => {
    const { t } = await show('fb-dashboard');

    const row = rowOf('Räum die Abhängigkeiten auf');
    expect(names().at(-1)).toBe('Räum die Abhängigkeiten auf');
    expect(row.querySelector('.gate .cell')?.classList.contains('resting')).toBe(true);
    expect(within(row).getByLabelText(t('sessions.mute.mark'))).toBeTruthy();
  });

  it('lists the sessions at work with what they have been doing, and marks a pinned one', async () => {
    const { t } = await show('claude-code-tower');

    const row = rowOf('Schreib Tests für die Projektliste');
    expect(statusOf(row)).toBe(t('start_page.status.working'));
    expect(within(row).getByLabelText(t('sessions.pin.mark'))).toBeTruthy();
    expect(row.textContent).toContain(t('projects.overview.changed_files', { count: '2' }));
  });

  it('shows what Claude Code suggests and sends it from the row', async () => {
    const { t, on } = await show('claude-code-tower');

    expect(
      screen.getByText(t('projects.overview.suggestion', { text: 'Starte die App mit make dev' })),
    ).toBeTruthy();
    await fireEvent.click(screen.getByText(t('projects.overview.send_suggestion')));

    expect(on.onSendSuggestion).toHaveBeenCalledWith(expect.objectContaining({ id: 'beispiel-1' }));
  });

  it('lists a merge request that waits for the user and opens its review', async () => {
    const { t, on } = await show('claude-code-tower');

    const row = document.querySelector('.request') as HTMLElement;
    expect(row.textContent).toContain('!482');
    expect(statusOf(row)).toBe(t('mr.review.to_review'));
    await fireEvent.click(within(row).getByText(t('projects.overview.review')));

    expect(on.onOpenReview).toHaveBeenCalledWith(482);
  });

  it('folds the sessions at rest away when there are many', async () => {
    const bridge = createExampleBridge();
    const [first] = (await bridge.listSessions()).filter((one) => one.id === 'beispiel-1');
    if (!first) throw new Error('no example session');
    const sessions = ['A', 'B', 'C', 'D', 'E'].map((title) => ({
      ...first,
      id: title,
      title,
      muted: false,
      suggestion: null,
      state: 'resting' as const,
    }));
    const { t } = await show('claude-code-tower', {
      ...bridge,
      listSessions: async () => sessions,
    });
    const shown = () => names().filter((name) => name?.length === 1);

    expect(shown()).toEqual(['A', 'B', 'C']);
    const more = screen.getByRole('button', {
      name: t('projects.overview.more_resting', { count: '2' }),
    });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    await fireEvent.click(more);

    expect(shown()).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(more.getAttribute('aria-expanded')).toBe('true');
  });

  it('says at a session at rest what the user wrote last', async () => {
    const recent = [
      { sessionId: 'beispiel-1', lastActiveSeconds: null, lastPrompt: 'mach weiter', account: 'x' },
    ];
    const bridge = createExampleBridge();
    const sessions = (await bridge.listSessions()).map((one) => ({
      ...one,
      suggestion: null,
      state: 'resting' as const,
    }));
    const { t } = await show(
      'claude-code-tower',
      { ...bridge, listSessions: async () => sessions },
      { recent: recent as RecentSession[] },
    );

    expect(screen.getByText(t('start_page.you', { text: 'mach weiter' }))).toBeTruthy();
  });

  it('sets a long name of a project like the wordmark instead of on flaps', async () => {
    const bridge = createExampleBridge();
    const long = 'ein-projekt-mit-einem-sehr-langen-namen';
    const projects = (await bridge.listProjects()).map((one) => ({ ...one, name: long }));
    await show(long, { ...bridge, listProjects: async () => projects });

    const heading = screen.getByRole('heading', { level: 2, name: long });
    expect(heading.querySelector('.flaps')).toBeNull();
  });

  it('tells when a session at rest was last active', async () => {
    await show('claude-code-tower');

    const row = rowOf('Grundgerüst für Tauri und Svelte');

    expect(row.querySelector('.when')?.getAttribute('title')).toMatch(/Zuletzt aktiv .*2026/);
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

    const row = rowOf('Welche Befehle hat das Makefile?');
    expect(row.textContent).toContain('Fable 5.2');
    const context = within(row).getByTitle(t('console.details.context', { percent: '82' }));
    expect(context.closest('.high')).toBeTruthy();
    const cost = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(1.84);
    // The amount holds a no-break space, so it is compared as it stands.
    expect(row.querySelector('.cost')?.textContent).toBe(cost);
  });

  it('opens the session that is clicked, once, and turns its status to boarding', async () => {
    const { t, on } = await show('fb-dashboard');

    await fireEvent.click(screen.getByText('Richte das Linting ein'));
    await fireEvent.click(screen.getByText('Räum die Abhängigkeiten auf'));

    expect(on.onOpenSession).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'beispiel-5' }),
    );
    expect(statusOf(rowOf('Richte das Linting ein'))).toBe(t('console.fresh.boarding'));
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
        now: new Date(),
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
