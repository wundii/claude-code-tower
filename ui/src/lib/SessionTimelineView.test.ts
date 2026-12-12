import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import { SessionFilesState } from './sessionFiles.svelte';
import { SessionsState } from './sessions.svelte';
import SessionTimelineView from './SessionTimelineView.svelte';
import { TimelineState } from './timeline.svelte';

const README = '/home/beispiel/Projekte/claude-code-tower/README.md';

async function show() {
  const bridge = createExampleBridge();
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const sessions = new SessionsState(bridge);
  await sessions.load();
  await sessions.select('beispiel-1');
  const session = sessions.selected!;
  const timeline = new TimelineState(bridge);
  const files = new SessionFilesState(bridge);
  await Promise.all([timeline.openSession(session, 'Makefile'), files.open(session, 'Makefile')]);
  const onShowCommand = vi.fn();
  const onShowFile = vi.fn();
  render(SessionTimelineView, {
    props: { timeline, files, sessions, locale: shell.locale, t, onShowCommand, onShowFile },
  });

  return { t, timeline, files, onShowCommand, onShowFile };
}

/** The command of a change in full, or the note that Tower does not know it any more. */
function commandOrNote(t: ReturnType<typeof createTranslate>) {
  return (text: string) => text === t('console.tool.output') || text === t('console.tool.unknown');
}

function rowOf(subject: string): HTMLElement {
  return screen.getByText(subject, { selector: '.subject' }).closest('button')!;
}

describe('SessionTimelineView', () => {
  it('lists the changes of the session and picks the newest', async () => {
    const { timeline } = await show();

    const rows = document.querySelectorAll('.view-list button');

    expect(rows).toHaveLength(timeline.entries.length);
    expect(rows[rows.length - 1]?.getAttribute('aria-current')).toBe('true');
  });

  it('shows how a changed file differs and leads to it in the files', async () => {
    const { t, onShowFile } = await show();

    await fireEvent.click(rowOf('README.md'));

    await waitFor(() =>
      expect(document.querySelector('.diff')?.textContent).toContain('Auf dem Host ist nur Docker'),
    );
    await fireEvent.click(screen.getByRole('button', { name: t('views.show_in_files') }));
    expect(onShowFile).toHaveBeenCalledWith(README);
  });

  it('shows the command of a change that is no file and leads to it', async () => {
    const { t, timeline, onShowCommand } = await show();
    const branch = timeline.entries.find((entry) => entry.event.kind === 'branchCreated')!;

    await fireEvent.click(rowOf(branch.event.subject));

    expect(await screen.findByText(commandOrNote(t))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('views.show_in_files') })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: t('views.show_command') }));
    expect(onShowCommand).toHaveBeenCalledWith(branch.event.toolId);
  });

  it('shows the command of a change that failed', async () => {
    const { t, timeline } = await show();
    const failed = timeline.entries.find((entry) => entry.event.failed)!;

    await fireEvent.click(rowOf(failed.event.subject));

    expect(rowOf(failed.event.subject).textContent).toContain(t('console.tool.failed'));
    expect(await screen.findByText(commandOrNote(t))).toBeTruthy();
  });

  it('narrows the changes by their kind and by what is typed', async () => {
    const { t, timeline } = await show();
    const filters = within(screen.getByRole('group', { name: t('timeline.filter_label') }));
    const fileChanges = timeline.entries.filter((entry) => entry.event.kind.startsWith('file'));

    await fireEvent.click(filters.getByText(t('timeline.filter.files')));
    expect(document.querySelectorAll('.view-list button')).toHaveLength(fileChanges.length);

    await fireEvent.input(screen.getByLabelText(t('timeline.search')), {
      target: { value: 'readme' },
    });
    expect(document.querySelectorAll('.view-list button')).toHaveLength(1);
  });

  it('says that nothing was changed yet', async () => {
    const { t, timeline } = await show();
    timeline.entries = [];

    expect(await screen.findByText(t('timeline.empty'))).toBeTruthy();
  });
});
