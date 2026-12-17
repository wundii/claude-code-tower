import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge, type CommitFile } from './bridge';
import GitCommitFiles from './GitCommitFiles.svelte';
import { createTranslate } from './i18n';

const FILES: CommitFile[] = [
  { path: 'ui/src/lib/a.ts', state: 'modified' },
  { path: 'ui/src/lib/b.ts', state: 'modified' },
  { path: 'ui/src/App.svelte', state: 'modified' },
  { path: 'ui/e2e/c.spec.ts', state: 'added' },
  { path: 'crates/core/src/d.rs', state: 'modified' },
  { path: 'README.md', state: 'modified' },
];

async function shown() {
  const { texts } = await createExampleBridge().loadAppShell();
  const t = createTranslate(texts);
  render(GitCommitFiles, { props: { files: FILES, onPick: () => {}, t } });
}

function folder(name: string): HTMLElement {
  return screen.getByRole('button', { name });
}

describe('GitCommitFiles', () => {
  it('opens and closes its folders as often as the user clicks', async () => {
    await shown();

    for (const name of ['ui', 'src', 'lib', 'e2e', 'crates/core/src']) {
      for (let click = 0; click < 6; click += 1) {
        // Looked up once per click: finding a button by its role takes long.
        const button = folder(name);
        const before = button.getAttribute('aria-expanded');
        await fireEvent.click(button);
        expect(button.getAttribute('aria-expanded')).toBe(before === 'true' ? 'false' : 'true');
      }
    }
  });

  it('hides what lies in a closed folder and shows it again', async () => {
    await shown();

    await fireEvent.click(folder('lib'));
    await fireEvent.click(folder('ui'));
    expect(screen.queryByText('App.svelte')).toBeNull();
    expect(screen.queryByRole('button', { name: 'lib' })).toBeNull();

    await fireEvent.click(folder('ui'));
    expect(screen.getByText('App.svelte')).toBeTruthy();
    expect(folder('lib').getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('a.ts')).toBeNull();

    await fireEvent.click(folder('lib'));
    expect(screen.getByText('a.ts')).toBeTruthy();
  });
});
