import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Worktree } from './bridge';
import { createTranslate } from './i18n';
import WorktreeCard from './WorktreeCard.svelte';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

/** 17:06 today, so only the time is written. */
function today(hour: number, minute: number): number {
  const at = new Date();
  at.setHours(hour, minute, 0, 0);
  return at.getTime() / 1000;
}

function worktree(more: Partial<Worktree> = {}): Worktree {
  return {
    folder: '/tmp/wt',
    start: 'origin/main',
    changes: {
      files: [
        {
          path: '/tmp/wt/docs/a.md',
          change: 'edited',
          language: 'markdown',
          diff: '@@ -1 +1 @@\n-alt\n+neu\n',
          added: 1,
          removed: 1,
        },
      ],
      more: 0,
    },
    added: 1,
    removed: 1,
    readSeconds: today(17, 6),
    gone: false,
    ...more,
  };
}

function show(shown: Worktree) {
  const onOpenFile = vi.fn();
  const { container } = render(WorktreeCard, {
    props: { worktree: shown, locale: 'de', t, onOpenFile },
  });

  return { container, onOpenFile };
}

const NOTHING = { changes: { files: [], more: 0 }, added: 0, removed: 0 };

describe('WorktreeCard', () => {
  // Without an observer everything counts as in sight.
  beforeEach(() => vi.stubGlobal('IntersectionObserver', undefined));
  afterEach(() => vi.unstubAllGlobals());

  it('names the folder, where it started, the lines and when it was read', () => {
    const { container } = show(worktree());

    expect(screen.getByText('/tmp/wt')).toBeTruthy();
    expect(screen.getByText('· von origin/main')).toBeTruthy();
    expect(container.querySelector('.top .added')?.textContent).toBe('+1');
    expect(container.querySelector('.top .removed')?.textContent).toBe('−1');
    expect(screen.getByText('Stand von 17:06')).toBeTruthy();
  });

  it('names each file from the worktree on and opens it on a click', async () => {
    const { onOpenFile } = show(worktree());

    await fireEvent.click(screen.getByRole('button', { name: 'docs/a.md' }));

    expect(onOpenFile).toHaveBeenCalledExactlyOnceWith('/tmp/wt/docs/a.md', expect.anything());
  });

  it('says so while nothing has changed', () => {
    show(worktree({ ...NOTHING, start: null }));

    expect(screen.getByText('Noch keine Änderungen')).toBeTruthy();
    expect(screen.queryByText(/von origin/)).toBeNull();
  });

  it('keeps what it read last once the worktree is gone', () => {
    show(worktree({ gone: true }));

    expect(screen.getByText('Worktree entfernt · Stand von 17:06')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'docs/a.md' })).toBeTruthy();
  });

  it('only says that it is gone if it was never read', () => {
    show(worktree({ ...NOTHING, gone: true, readSeconds: null }));

    expect(screen.getByText('Worktree entfernt')).toBeTruthy();
    expect(screen.queryByText('Noch keine Änderungen')).toBeNull();
  });
});
