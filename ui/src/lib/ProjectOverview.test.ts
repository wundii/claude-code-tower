import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ProjectOverview from './ProjectOverview.svelte';
import { createExampleBridge } from './bridge';
import type { Bridge, Project } from './bridge';
import { FileConflictsState } from './fileConflicts.svelte';
import { createTranslate } from './i18n';
import { ProjectOverviewState } from './projectOverview.svelte';
import { SessionsState } from './sessions.svelte';

async function show(name: string, bridge: Bridge = createExampleBridge()) {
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
    onResume: vi.fn(),
    onNewSession: vi.fn(),
    onTimeline: vi.fn(),
    onStashes: vi.fn(),
    onGitLog: vi.fn(),
  };

  render(ProjectOverview, {
    props: {
      project,
      sessions: sessions.ofProject(project.path),
      overview,
      conflicts,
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

  it('opens the stashes, the timeline and a new session from its head', async () => {
    const { t, on } = await show('fb-dashboard');

    await fireEvent.click(screen.getByText(t('stashes.open', { count: '2' })));
    await fireEvent.click(screen.getByText(t('timeline.open')));
    await fireEvent.click(screen.getByText(t('sessions.new.open')));

    expect(on.onStashes).toHaveBeenCalledOnce();
    expect(on.onTimeline).toHaveBeenCalledOnce();
    expect(on.onNewSession).toHaveBeenCalledOnce();
  });

  it('does not offer stashes a project does not have', async () => {
    const { t } = await show('claude-code-tower');

    expect(screen.queryByText(t('stashes.open', { count: '0' }))).toBeNull();
  });

  it('shows the sessions as cards in the order of the side bar, each with its state', async () => {
    const { t } = await show('fb-dashboard');

    const cards = [...document.querySelectorAll('.card')];
    expect(cards.map((card) => card.querySelector('.title')?.textContent)).toEqual([
      'Räum die Abhängigkeiten auf',
      'Aktualisiere die Abhängigkeiten',
      'Richte das Linting ein',
    ]);
    expect(cards[1]?.classList.contains('needsYou')).toBe(true);
    expect(cards[1]?.textContent).toContain(t('sessions.state.needs_you'));
  });

  it('marks the card of a muted session and takes its colour away', async () => {
    const { t } = await show('fb-dashboard');

    const card = screen.getByText('Räum die Abhängigkeiten auf').closest('.card') as HTMLElement;
    expect(card.classList.contains('muted')).toBe(true);
    expect(within(card).getByLabelText(t('sessions.mute.mark'))).toBeTruthy();
  });

  it('marks the card of a pinned session', async () => {
    const { t } = await show('claude-code-tower');

    const card = screen.getByText('Schreib Tests für die Projektliste').closest('.card');
    expect(within(card as HTMLElement).getByLabelText(t('sessions.pin.mark'))).toBeTruthy();
  });

  it('shows what Claude Code suggests as the next message', async () => {
    const { t } = await show('claude-code-tower');

    expect(
      screen.getByText(t('projects.overview.suggestion', { text: 'Starte die App mit make dev' })),
    ).toBeTruthy();
  });

  it('tells what a session without a suggestion has been doing', async () => {
    const { t } = await show('claude-code-tower');

    const card = screen.getByText('Schreib Tests für die Projektliste').closest('button')!;

    expect(card.textContent).toMatch(/Zuletzt aktiv .*2026/);
    expect(card.textContent).toContain(t('projects.overview.changed_files', { count: '2' }));
  });

  it('shows the model, how full the context is and the cost of a session', async () => {
    const bridge = createExampleBridge();
    const sessions = await bridge.listSessions();
    const withFigures = sessions.map((session) =>
      session.id === 'beispiel-1'
        ? {
            ...session,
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

    const card = screen.getByText('Welche Befehle hat das Makefile?').closest('.card');
    const inCard = within(card as HTMLElement);
    expect(inCard.getByText('Fable 5.2')).toBeTruthy();
    const context = inCard.getByText(t('console.details.context', { percent: '82' }));
    expect(context.classList.contains('high')).toBe(true);
    const cost = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(1.84);
    // The amount holds a no-break space, so it is compared as it stands.
    expect((card as HTMLElement).querySelector('.cost')?.textContent).toBe(cost);
  });

  it('opens the session whose card is clicked', async () => {
    const { on } = await show('fb-dashboard');

    await fireEvent.click(screen.getByText('Richte das Linting ein'));

    expect(on.onOpenSession).toHaveBeenCalledWith(expect.objectContaining({ id: 'beispiel-5' }));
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
    expect(rows[0]?.textContent).toContain(newest.sessionTitle ?? t('sessions.untitled'));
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
        onResume: vi.fn(),
        onNewSession: vi.fn(),
        onTimeline: vi.fn(),
        onStashes: vi.fn(),
        onGitLog: vi.fn(),
      },
    });

    expect(screen.getAllByText(t('projects.overview.loading'))).toHaveLength(2);
  });
});
