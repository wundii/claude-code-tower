import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ProjectList from './ProjectList.svelte';
import { createExampleBridge } from './bridge';
import type { Bridge } from './bridge';
import { CollapsedProjectsState } from './collapsedProjects.svelte';
import { createTranslate } from './i18n';
import { FileConflictsState } from './fileConflicts.svelte';
import { ProjectsState } from './projects.svelte';
import { SessionsState } from './sessions.svelte';

async function show(bridge: Bridge) {
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const reportError = vi.fn();
  const onNewSession = vi.fn();
  const onStashes = vi.fn();
  const onTimeline = vi.fn();
  const onSessionTimeline = vi.fn();
  const onSessionFiles = vi.fn();
  const conflicts = new FileConflictsState(bridge);
  await conflicts.load();
  const projects = new ProjectsState(bridge, reportError);
  await projects.load();
  const sessions = new SessionsState(bridge);
  await sessions.load();
  const collapsed = new CollapsedProjectsState();

  render(ProjectList, {
    props: {
      projects,
      sessions,
      t,
      onNewSession,
      onStashes,
      onTimeline,
      onSessionTimeline,
      onSessionFiles,
      conflicts,
      collapsed,
    },
  });

  return {
    collapsed,
    projects,
    sessions,
    t,
    reportError,
    onNewSession,
    onStashes,
    onTimeline,
    onSessionTimeline,
    onSessionFiles,
  };
}

describe('ProjectList', () => {
  it('offers to add a project if there is none', async () => {
    const { t } = await show(createExampleBridge({ empty: true }));

    expect(screen.getByText(t('projects.empty.title'))).toBeTruthy();
    expect(screen.getByText(t('projects.add'))).toBeTruthy();
  });

  it('adds a project and marks it as selected', async () => {
    const { t } = await show(createExampleBridge({ empty: true }));

    await fireEvent.click(screen.getByText(t('projects.add')));

    const name = await screen.findByText('neues-projekt');
    expect(name.closest('button')?.getAttribute('aria-current')).toBe('true');
  });

  it('lists the projects and marks a missing folder', async () => {
    const { t } = await show(createExampleBridge());

    expect(screen.getByText('claude-code-tower')).toBeTruthy();
    expect(screen.getAllByText(t('projects.folder_missing'))).toHaveLength(1);
  });

  it('shows the overview of the project whose name is clicked: no session is shown any more', async () => {
    const { projects, sessions } = await show(createExampleBridge());
    await fireEvent.click(screen.getByText('Welche Befehle hat das Makefile?'));

    await fireEvent.click(screen.getByText('fb-dashboard'));

    expect(projects.selectedPath).toBe('/home/beispiel/Projekte/fb-dashboard');
    expect(sessions.selectedId).toBeNull();
    const name = screen.getByText('fb-dashboard');
    expect(name.closest('button')?.getAttribute('aria-current')).toBe('true');
    expect(name.closest('.row')?.hasAttribute('data-marked')).toBe(true);
  });

  it('moves a project one place with Alt and an arrow key, and not past the ends', async () => {
    const { projects } = await show(createExampleBridge());
    const names = () => projects.list.map((project) => project.name);
    const name = screen.getByText('fb-dashboard').closest('button') as HTMLButtonElement;

    await fireEvent.keyDown(name, { key: 'ArrowUp', altKey: true });
    await waitFor(() =>
      expect(names()).toEqual(['fb-dashboard', 'claude-code-tower', 'altes-experiment']),
    );
    await fireEvent.keyDown(screen.getByText('fb-dashboard').closest('button')!, {
      key: 'ArrowUp',
      altKey: true,
    });
    await fireEvent.keyDown(screen.getByText('fb-dashboard').closest('button')!, {
      key: 'ArrowUp',
    });
    expect(names()).toEqual(['fb-dashboard', 'claude-code-tower', 'altes-experiment']);
  });

  it('moves a project to where it is dragged, and a short press is still a click', async () => {
    const { projects } = await show(createExampleBridge());
    const names = () => projects.list.map((project) => project.name);
    const sections = [...document.querySelectorAll('section')];
    sections.forEach((section, index) => {
      section.getBoundingClientRect = () =>
        ({ top: index * 50, bottom: index * 50 + 40 }) as DOMRect;
    });
    const name = screen.getByText('claude-code-tower').closest('button') as HTMLButtonElement;
    name.setPointerCapture = () => {};

    await fireEvent.pointerDown(name, { button: 0, clientY: 10 });
    await fireEvent.pointerMove(name, { clientY: 130 });
    await fireEvent.pointerUp(name, { clientY: 130 });
    await fireEvent.click(name);

    await waitFor(() =>
      expect(names()).toEqual(['fb-dashboard', 'altes-experiment', 'claude-code-tower']),
    );
    expect(projects.selectedPath).toBeNull();

    const other = screen.getByText('fb-dashboard').closest('button') as HTMLButtonElement;
    await fireEvent.pointerDown(other, { button: 0, clientY: 10 });
    await fireEvent.pointerMove(other, { clientY: 12 });
    await fireEvent.pointerUp(other, { clientY: 12 });
    await fireEvent.click(other);

    expect(names()).toEqual(['fb-dashboard', 'altes-experiment', 'claude-code-tower']);
    expect(projects.selectedPath).toBe('/home/beispiel/Projekte/fb-dashboard');
  });

  it('shows the branch of a project behind its name', async () => {
    await show(createExampleBridge());

    expect(screen.getByText('fb-dashboard').closest('button')?.textContent).toContain(
      'feature/usage',
    );
  });

  it('collapses a project to its row and shows a dot for each hidden session', async () => {
    const { t } = await show(createExampleBridge());
    const arrow = screen.getByLabelText(t('projects.collapse', { name: 'fb-dashboard' }));
    expect(arrow.getAttribute('aria-expanded')).toBe('true');

    await fireEvent.click(arrow);

    expect(screen.queryByText('Richte das Linting ein')).toBeNull();
    expect(screen.getByText('Welche Befehle hat das Makefile?')).toBeTruthy();
    const row = screen.getByText('fb-dashboard').closest('.row') as HTMLElement;
    const dots = [...row.querySelectorAll('.dots .dot')];
    expect(dots.map((dot) => dot.getAttribute('title'))).toEqual([
      'Räum die Abhängigkeiten auf',
      'Aktualisiere die Abhängigkeiten',
      'Richte das Linting ein',
    ]);
    expect(dots[0]?.classList.contains('muted')).toBe(true);
    expect(dots[1]?.classList.contains('needsYou')).toBe(true);
    expect(
      screen
        .getByLabelText(t('projects.expand', { name: 'fb-dashboard' }))
        .getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('opens a collapsed project again', async () => {
    const { t } = await show(createExampleBridge());
    await fireEvent.click(screen.getByLabelText(t('projects.collapse', { name: 'fb-dashboard' })));

    await fireEvent.click(screen.getByLabelText(t('projects.expand', { name: 'fb-dashboard' })));

    expect(screen.getByText('Richte das Linting ein')).toBeTruthy();
  });

  it('has no arrow at a project without sessions', async () => {
    const { t } = await show(createExampleBridge());

    expect(
      screen.queryByLabelText(t('projects.collapse', { name: 'altes-experiment' })),
    ).toBeNull();
  });

  it('puts the selection on the row of a collapsed project that holds the shown session', async () => {
    const { t, sessions } = await show(createExampleBridge());
    await fireEvent.click(screen.getByText('Richte das Linting ein'));
    const row = screen.getByText('fb-dashboard').closest('.row') as HTMLElement;
    expect(row.hasAttribute('data-marked')).toBe(false);

    await fireEvent.click(screen.getByLabelText(t('projects.collapse', { name: 'fb-dashboard' })));

    expect(row.hasAttribute('data-marked')).toBe(true);
    expect(sessions.selected?.title).toBe('Richte das Linting ein');
  });

  it('leaves a collapsed project collapsed when a session in it is shown', async () => {
    const { t, sessions, collapsed } = await show(createExampleBridge());
    await fireEvent.click(screen.getByLabelText(t('projects.collapse', { name: 'fb-dashboard' })));

    await sessions.select('beispiel-5');

    expect(collapsed.has('/home/beispiel/Projekte/fb-dashboard')).toBe(true);
    expect(screen.queryByText('Richte das Linting ein')).toBeNull();
  });

  it('asks for a new session from the plus of a project, which a missing folder lacks', async () => {
    const { t, onNewSession } = await show(createExampleBridge());

    await fireEvent.click(
      screen.getByLabelText(t('projects.new_session', { name: 'fb-dashboard' })),
    );

    expect(onNewSession).toHaveBeenCalledWith(expect.objectContaining({ name: 'fb-dashboard' }));
    expect(
      screen.queryByLabelText(t('projects.new_session', { name: 'altes-experiment' })),
    ).toBeNull();
  });

  it('removes a project', async () => {
    const { t } = await show(createExampleBridge());

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'altes-experiment' })));
    await fireEvent.click(screen.getByText(t('projects.remove', { name: 'altes-experiment' })));

    await waitFor(() => expect(screen.queryByText('altes-experiment')).toBeNull());
    expect(screen.getByText('claude-code-tower')).toBeTruthy();
  });

  it('keeps a project that still has sessions and reports why', async () => {
    const { t, reportError } = await show(createExampleBridge());

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'fb-dashboard' })));
    await fireEvent.click(screen.getByText(t('projects.remove', { name: 'fb-dashboard' })));

    await waitFor(() => expect(reportError).toHaveBeenCalledWith({ kind: 'hasSessions' }));
    expect(screen.getByText('fb-dashboard')).toBeTruthy();
  });

  it('lists the sessions under their project, each with its state', async () => {
    const { t } = await show(createExampleBridge());

    expect(screen.getByText('Welche Befehle hat das Makefile?')).toBeTruthy();
    expect(screen.getAllByText(t('sessions.state.working'))).toHaveLength(1);
    expect(screen.getAllByText(t('sessions.state.your_turn'))).toHaveLength(1);
    expect(screen.getAllByText(t('sessions.state.resting'))).toHaveLength(2);
    expect(screen.getAllByText(t('sessions.state.needs_you'))).toHaveLength(2);
  });

  it('selects the session that is clicked, and its project', async () => {
    const { projects, sessions } = await show(createExampleBridge());

    await fireEvent.click(screen.getByText('Räum die Abhängigkeiten auf'));

    expect(sessions.selectedId).toBe('beispiel-3');
    expect(projects.selectedPath).toBe('/home/beispiel/Projekte/fb-dashboard');
  });

  it('asks for a new session in the project whose button is clicked', async () => {
    const { t, onNewSession } = await show(createExampleBridge());

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'fb-dashboard' })));
    await fireEvent.click(screen.getByLabelText(`${t('sessions.new.open')}: fb-dashboard`));

    expect(onNewSession).toHaveBeenCalledOnce();
    expect(onNewSession.mock.calls[0]![0].name).toBe('fb-dashboard');
  });

  it('opens the folder of a project in the file manager', async () => {
    const bridge = createExampleBridge();
    const opened = vi.spyOn(bridge, 'openLink').mockResolvedValue(true);
    const { t } = await show(bridge);

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'fb-dashboard' })));
    await fireEvent.click(screen.getByLabelText(`${t('projects.open_folder')}: fb-dashboard`));

    expect(opened).toHaveBeenCalledWith('file:///home/beispiel/Projekte/fb-dashboard');
  });

  it('opens a terminal in the folder of a project', async () => {
    const bridge = createExampleBridge();
    const opened = vi.spyOn(bridge, 'openProjectTerminal').mockResolvedValue(true);
    const { t } = await show(bridge);

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'fb-dashboard' })));
    await fireEvent.click(screen.getByLabelText(`${t('projects.open_terminal')}: fb-dashboard`));

    expect(opened).toHaveBeenCalledWith('/home/beispiel/Projekte/fb-dashboard');
  });

  it('offers no new session in a project whose folder is missing', async () => {
    const { t } = await show(createExampleBridge());

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'altes-experiment' })));
    const button = screen.getByLabelText(`${t('sessions.new.open')}: altes-experiment`);

    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it('reports why a folder could not be added', async () => {
    const bridge = { ...createExampleBridge({ empty: true }), chooseFolder: async () => 'nothing' };
    const { t, reportError } = await show(bridge);

    await fireEvent.click(screen.getByText(t('projects.add')));

    await waitFor(() =>
      expect(reportError).toHaveBeenCalledWith({ kind: 'notAFolder', path: 'nothing' }),
    );
  });

  it('offers the stashes of a project that has some', async () => {
    const { t, onStashes } = await show(createExampleBridge());

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'fb-dashboard' })));
    await fireEvent.click(screen.getByText(t('stashes.open', { count: '2' })));

    expect(onStashes).toHaveBeenCalledOnce();
  });

  it('offers no stashes for a project without any', async () => {
    const { t } = await show(createExampleBridge());

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'claude-code-tower' })));

    expect(screen.queryByText(/^Stashes/)).toBeNull();
  });

  it('offers the timeline of a project', async () => {
    const { t, onTimeline } = await show(createExampleBridge());

    await fireEvent.click(screen.getByLabelText(t('projects.menu', { name: 'fb-dashboard' })));
    await fireEvent.click(screen.getByText(t('timeline.open')));

    expect(onTimeline).toHaveBeenCalledOnce();
  });

  it('lets the user type a new name for a session', async () => {
    const { t, sessions } = await show(createExampleBridge());
    const title = 'Welche Befehle hat das Makefile?';

    await fireEvent.click(screen.getByLabelText(t('sessions.menu', { title })));
    await fireEvent.click(screen.getByLabelText(t('sessions.rename.label', { title })));
    const field = screen.getByLabelText(t('sessions.rename.field'));
    await fireEvent.input(field, { target: { value: 'Makefile erklären' } });
    await fireEvent.submit(field.closest('form')!);

    await waitFor(() => expect(screen.getByText('Makefile erklären')).toBeTruthy());
    expect(sessions.list.some((session) => session.title === 'Makefile erklären')).toBe(true);
  });

  it('keeps the old name when renaming is given up with Escape', async () => {
    const { t } = await show(createExampleBridge());
    const title = 'Welche Befehle hat das Makefile?';

    await fireEvent.dblClick(screen.getByText(title));
    const field = screen.getByLabelText(t('sessions.rename.field'));
    await fireEvent.input(field, { target: { value: 'anders' } });
    await fireEvent.keyDown(field, { key: 'Escape' });

    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.queryByText('anders')).toBeNull();
  });

  it('offers the timeline of a session in its menu', async () => {
    const { t, onSessionTimeline } = await show(createExampleBridge());
    const title = 'Welche Befehle hat das Makefile?';

    await fireEvent.click(screen.getByLabelText(t('sessions.menu', { title })));
    await fireEvent.click(screen.getAllByText(t('timeline.open'))[0]!);

    expect(onSessionTimeline).toHaveBeenCalledOnce();
  });

  function titlesOf(projectName: string): (string | null | undefined)[] {
    const section = screen.getByText(projectName).closest('section')!;

    return [...section.querySelectorAll('.session .title')].map((title) => title.textContent);
  }

  it('shows a pinned session first in its project, with a pin', async () => {
    const { t } = await show(createExampleBridge());
    const pinned = 'Schreib Tests für die Projektliste';

    expect(titlesOf('claude-code-tower')[0]).toBe(pinned);
    const marks = screen.getAllByLabelText(t('sessions.pin.mark'));
    expect(marks).toHaveLength(1);
    expect(marks[0]!.closest('.session')?.textContent).toContain(pinned);
  });

  // The menu's button is asked for by its role: a menu that was closed may still fade out.
  it('pins a session from its menu and takes the pin away again', async () => {
    const { t } = await show(createExampleBridge());
    const title = 'Welche Befehle hat das Makefile?';

    await fireEvent.click(screen.getByRole('button', { name: t('sessions.menu', { title }) }));
    await fireEvent.click(screen.getByText(t('sessions.pin.on')));

    // It stands behind the one that was pinned before, and before the others.
    await waitFor(() => expect(titlesOf('claude-code-tower')[1]).toBe(title));
    expect(screen.getAllByLabelText(t('sessions.pin.mark'))).toHaveLength(2);

    await fireEvent.click(screen.getByRole('button', { name: t('sessions.menu', { title }) }));
    await fireEvent.click(screen.getByText(t('sessions.pin.off')));

    await waitFor(() => expect(screen.getAllByLabelText(t('sessions.pin.mark'))).toHaveLength(1));
    expect(titlesOf('claude-code-tower')[1]).toBe(title);
  });

  it('shows a muted session subdued, with a sign', async () => {
    const { t } = await show(createExampleBridge());

    const marks = screen.getAllByLabelText(t('sessions.mute.mark'));

    expect(marks).toHaveLength(1);
    const row = marks[0]!.closest('.session')!;
    expect(row.textContent).toContain('Räum die Abhängigkeiten auf');
    expect(row.classList.contains('muted')).toBe(true);
  });

  it('mutes a session from its menu and lets it ask again', async () => {
    const { t, sessions } = await show(createExampleBridge());
    const title = 'Richte das Linting ein';
    const row = () => screen.getByText(title).closest('.session')!;

    await fireEvent.click(screen.getByRole('button', { name: t('sessions.menu', { title }) }));
    await fireEvent.click(screen.getByText(t('sessions.mute.on')));

    await waitFor(() => expect(row().classList.contains('muted')).toBe(true));
    expect(screen.getAllByLabelText(t('sessions.mute.mark'))).toHaveLength(2);
    // It can be opened as before.
    await fireEvent.click(screen.getByText(title));
    expect(sessions.selected?.title).toBe(title);

    await fireEvent.click(screen.getByRole('button', { name: t('sessions.menu', { title }) }));
    await fireEvent.click(screen.getByText(t('sessions.mute.off')));

    await waitFor(() => expect(row().classList.contains('muted')).toBe(false));
  });
  it('opens the files of a session from its menu', async () => {
    const { t, onSessionFiles } = await show(createExampleBridge());

    await fireEvent.click(
      screen.getByRole('button', {
        name: t('sessions.menu', { title: 'Welche Befehle hat das Makefile?' }),
      }),
    );
    await fireEvent.click(screen.getByRole('menuitem', { name: t('files.open') }));

    expect(onSessionFiles).toHaveBeenCalledOnce();
    expect(onSessionFiles.mock.calls[0]?.[0].id).toBe('beispiel-1');
  });

  it('marks a session that writes to the same files as another one', async () => {
    const { t } = await show(createExampleBridge());

    const marks = screen.getAllByRole('img', { name: t('sessions.conflict_mark') });

    expect(marks.map((mark) => mark.getAttribute('title'))).toEqual([
      t('sessions.conflict', { sessions: 'Welche Befehle hat das Makefile?' }),
      t('sessions.conflict', { sessions: 'Schreib Tests für die Projektliste' }),
    ]);
    expect(marks).toHaveLength(2);
  });
});
