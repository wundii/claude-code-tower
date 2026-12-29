import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BashChanges from './BashChanges.svelte';
import { createExampleBridge, type ChangedFile } from './bridge';
import { createTranslate } from './i18n';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

/** An edited file with so many new lines. */
function file(path: string, lines = 1, more: Partial<ChangedFile> = {}): ChangedFile {
  const added = Array.from({ length: lines }, (_, index) => `+Zeile ${index + 1}\n`).join('');
  return {
    path,
    change: 'edited',
    language: '',
    diff: `@@ -0,0 +1,${lines} @@\n${added}`,
    added: lines,
    removed: 0,
    ...more,
  };
}

function show(files: ChangedFile[], more = 0, query = '') {
  const onOpenFile = vi.fn();
  const { container, rerender } = render(BashChanges, {
    props: { changes: { files, more }, projectPath: '/work', query, t, onOpenFile },
  });

  return { lines: () => container.querySelectorAll('.line').length, onOpenFile, rerender };
}

describe('BashChanges', () => {
  it('opens what holds the searched text and leaves it open after the search', async () => {
    const files = [1, 2, 3, 4, 5, 6].map((number) => file(`/work/${number}.txt`));
    files[5] = file('/work/lang.txt', 40);
    const { lines, rerender } = show(files, 0, 'zeile 33');

    await waitFor(() => expect(lines()).toBeGreaterThanOrEqual(40));
    expect(screen.getByRole('button', { name: 'lang.txt' })).toBeTruthy();

    await rerender({ query: '' });

    expect(lines()).toBeGreaterThanOrEqual(40);
  });

  // Without an observer everything counts as in sight.
  beforeEach(() => vi.stubGlobal('IntersectionObserver', undefined));
  afterEach(() => vi.unstubAllGlobals());

  it('names each file from the folder of the project on and opens it on a click', async () => {
    const { onOpenFile } = show([file('/work/src/a.ts'), file('/else/b.ts')]);
    expect(screen.getByText('/else/b.ts')).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'src/a.ts' }));

    expect(onOpenFile).toHaveBeenCalledExactlyOnceWith('/work/src/a.ts', null);
  });

  it('draws the start of a long diff and all of it on request', async () => {
    const { lines } = show([file('/work/a', 40)]);
    expect(lines()).toBe(10);

    const all = t('console.changes.all_lines', { count: '40' });
    await fireEvent.click(screen.getByRole('button', { name: all }));
    expect(lines()).toBe(40);

    const fewer = t('console.changes.fewer_lines');
    await fireEvent.click(screen.getByRole('button', { name: fewer }));
    expect(lines()).toBe(10);
  });

  it('draws a diff at once that is only a little longer', () => {
    const { lines } = show([file('/work/a', 13)]);

    expect(lines()).toBe(13);
    expect(screen.queryByText(t('console.changes.fewer_lines'))).toBeNull();
  });

  it('draws a diff only once it comes into sight and keeps its room until then', () => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );

    const { lines } = show([file('/work/a', 3)]);

    expect(lines()).toBe(0);
    expect(document.querySelector<HTMLElement>('.lines')?.style.minHeight).toBe('104px');
  });

  it('keeps what was in a deleted file closed and the file itself cannot be opened', async () => {
    const { lines } = show([file('/work/weg', 3, { change: 'deleted' })]);
    expect(lines()).toBe(0);
    expect(screen.queryByRole('button', { name: 'weg' })).toBeNull();

    const all = t('console.changes.all_lines', { count: '3' });
    await fireEvent.click(screen.getByRole('button', { name: all }));

    expect(lines()).toBe(3);
  });

  it('says so when a file comes without a diff', () => {
    show([file('/work/bild.png', 0, { diff: null })]);

    expect(screen.getByText(t('console.changes.no_diff'))).toBeTruthy();
  });

  it('shows the first files, the others on request, and counts those without a name', async () => {
    show(
      Array.from({ length: 8 }, (_, index) => file(`/work/${index}`)),
      7,
    );
    expect(screen.queryByText('5')).toBeNull();

    const others = t('console.changes.more_files', { count: '3' });
    await fireEvent.click(screen.getByRole('button', { name: others }));

    expect(screen.getByRole('button', { name: '7' })).toBeTruthy();
    expect(screen.getByText(t('console.changes.not_named', { count: '7' }))).toBeTruthy();
  });

  it('opens a file at all the lines that changed, or at those of one section', async () => {
    const diff = '@@ -3,2 +3,2 @@\n-alt\n+neu\n ende\n@@ -20,1 +20,2 @@\n da\n+dazu\n';
    const { onOpenFile } = show([file('/work/a.txt', 1, { diff })]);

    await fireEvent.click(screen.getByRole('button', { name: 'a.txt' }));
    // The name stands for the whole change: all its places are marked.
    expect(onOpenFile).toHaveBeenLastCalledWith('/work/a.txt', {
      from: 3,
      lines: ['neu', 'ende'],
      edits: { runs: [{ at: 0, count: 1 }], first: 0 },
      others: [
        { from: 20, lines: ['da', 'dazu'], edits: { runs: [{ at: 1, count: 1 }], first: 1 } },
      ],
    });

    await fireEvent.click(
      await screen.findByRole('button', { name: t('diff.lines', { from: '20', to: '21' }) }),
    );
    // The other place of the change is marked in the file, too.
    expect(onOpenFile).toHaveBeenLastCalledWith('/work/a.txt', {
      from: 20,
      lines: ['da', 'dazu'],
      edits: { runs: [{ at: 1, count: 1 }], first: 1 },
      others: [
        { from: 3, lines: ['neu', 'ende'], edits: { runs: [{ at: 0, count: 1 }], first: 0 } },
      ],
    });
  });
});
