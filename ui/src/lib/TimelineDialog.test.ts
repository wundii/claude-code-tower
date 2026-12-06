import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { EXAMPLE_PROJECT_WITH_SESSIONS } from './bridge/example';
import { createTranslate } from './i18n';
import TimelineDialog from './TimelineDialog.svelte';
import { TimelineState } from './timeline.svelte';

const bridge = createExampleBridge();
const shell = await bridge.loadAppShell();
const t = createTranslate(shell.texts);
/** The title of the example session that has a timeline. */
const CHANGED_SOMETHING = 'Welche Befehle hat das Makefile?';
const listed = await bridge.listSessions();
// The session that changed something first, then the others.
const sessions = [
  ...listed.filter((session) => session.title === CHANGED_SOMETHING),
  ...listed.filter((session) => session.title !== CHANGED_SOMETHING),
];
const projects = await bridge.listProjects();
const project = projects.find((candidate) => candidate.path === EXAMPLE_PROJECT_WITH_SESSIONS)!;

function show(timeline: TimelineState) {
  const onShowToolCall = vi.fn();
  const onOpenFile = vi.fn();
  const onOpenInEditor = vi.fn();
  render(TimelineDialog, {
    props: { timeline, locale: shell.locale, t, onShowToolCall, onOpenFile, onOpenInEditor },
  });

  return { onShowToolCall, onOpenFile, onOpenInEditor };
}

async function ofSession(position = 0) {
  const timeline = new TimelineState(bridge);
  await timeline.openSession(sessions[position]!, 'Makefile');

  return { timeline, ...show(timeline) };
}

describe('TimelineDialog', () => {
  it('names the session whose changes it shows', async () => {
    await ofSession();

    expect(
      screen.getByRole('dialog', { name: t('timeline.title.session', { title: 'Makefile' }) }),
    ).toBeTruthy();
  });

  it('lists what was changed with the kind of change', async () => {
    await ofSession();

    expect(screen.getByText(t('timeline.kind.branch_created'))).toBeTruthy();
    expect(screen.getByText('docs/befehle')).toBeTruthy();
    expect(screen.getByText(t('timeline.kind.file_deleted'))).toBeTruthy();
    expect(screen.getByText(t('timeline.kind.stash_created'))).toBeTruthy();
  });

  it('marks a change whose tool call failed', async () => {
    await ofSession();

    expect(screen.getAllByText(t('console.tool.failed'))).toHaveLength(2);
  });

  it('asks for the tool call of a change that is picked', async () => {
    const { onShowToolCall } = await ofSession();

    await fireEvent.click(screen.getByText('docs/befehle'));

    expect(onShowToolCall).toHaveBeenCalledWith('t3');
  });

  it('says that nothing was changed', async () => {
    await ofSession(1);

    expect(screen.getByText(t('timeline.empty'))).toBeTruthy();
  });

  it('names the project and offers no tool calls for its changes', async () => {
    const timeline = new TimelineState(bridge);
    await timeline.openProject(project);
    show(timeline);

    expect(
      screen.getByRole('dialog', { name: t('timeline.title.project', { name: project.name }) }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'docs/befehle' })).toBeNull();
    expect(screen.getByText('befehle.md')).toBeTruthy();
  });

  it('closes with Escape', async () => {
    const { timeline } = await ofSession();

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(timeline.scope).toBeNull();
  });

  it('asks for the file of a change that made or changed one', async () => {
    const { onOpenFile } = await ofSession();
    const path = '/home/beispiel/Projekte/claude-code-tower/docs/befehle.md';

    await fireEvent.click(screen.getByLabelText(t('file.open', { path })));

    expect(onOpenFile).toHaveBeenCalledWith(path, EXAMPLE_PROJECT_WITH_SESSIONS);
  });

  it('offers no file for one that was deleted', async () => {
    await ofSession();

    expect(screen.queryByLabelText(t('file.open', { path: 'notizen.txt' }))).toBeNull();
  });

  it('asks to open the file of a change in the editor', async () => {
    const { onOpenInEditor } = await ofSession();
    const path = '/home/beispiel/Projekte/claude-code-tower/README.md';

    await fireEvent.click(screen.getByLabelText(`${t('editor.open')}: ${path}`));

    expect(onOpenInEditor).toHaveBeenCalledWith(path, EXAMPLE_PROJECT_WITH_SESSIONS);
  });

  it('shows the changes of all projects with the project of each', async () => {
    const timeline = new TimelineState(bridge);
    await timeline.openAll();
    show(timeline);

    expect(screen.getByText(t('timeline.title.all'))).toBeTruthy();
    expect(screen.getAllByText('claude-code-tower').length).toBeGreaterThan(0);
  });

  it('shows only the changes that fit the search', async () => {
    await ofSession();

    await fireEvent.input(screen.getByLabelText(t('timeline.search')), {
      target: { value: 'readme' },
    });

    expect(screen.getByText('README.md')).toBeTruthy();
    expect(screen.queryByText('befehle.md')).toBeNull();
  });

  it('says that no change fits the search', async () => {
    await ofSession();

    await fireEvent.input(screen.getByLabelText(t('timeline.search')), {
      target: { value: 'gibt es nicht' },
    });

    expect(screen.getByText(t('timeline.no_match'))).toBeTruthy();
  });

  it('narrows the changes to one kind and to those that failed', async () => {
    await ofSession();

    await fireEvent.click(screen.getByRole('button', { name: /^Dateien/ }));
    expect(screen.getByText('README.md')).toBeTruthy();
    expect(screen.queryByText('docs/befehle')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: /^Fehlgeschlagene/ }));
    expect(screen.queryByText('README.md')).toBeNull();
    expect(screen.getByText('origin docs/befehle')).toBeTruthy();
  });

  it('names the session once above its changes in the timeline of a project', async () => {
    const timeline = new TimelineState(bridge);
    await timeline.openProject(project);
    show(timeline);

    expect(document.querySelectorAll('li.by')).toHaveLength(1);
  });
});
