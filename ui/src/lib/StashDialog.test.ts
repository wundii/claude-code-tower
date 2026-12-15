import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import StashDialog from './StashDialog.svelte';
import { StashesState } from './stashes.svelte';

const bridge = createExampleBridge();
const shell = await bridge.loadAppShell();
const t = createTranslate(shell.texts);
const projects = await bridge.listProjects();
const withStashes = projects.find((project) => project.stashes > 0)!;
const withoutStashes = projects.find((project) => project.stashes === 0)!;

async function show(project = withStashes) {
  const stashes = new StashesState(bridge);
  await stashes.open(project);
  render(StashDialog, { props: { stashes, locale: shell.locale, t } });

  return stashes;
}

describe('StashDialog', () => {
  // Without it, what would come into sight is drawn at once.
  beforeEach(() => vi.stubGlobal('IntersectionObserver', undefined));

  it('lists the stashes with their message and branch', async () => {
    await show();

    expect(screen.getByText('Balken für die Limits, noch ohne Tests')).toBeTruthy();
    expect(screen.getByText(t('stashes.branch', { branch: 'main' }))).toBeTruthy();
  });

  it('shows what the newest stash contains', async () => {
    await show();

    expect(document.querySelector('.diff')?.textContent).toContain('isHigh');
    expect(screen.getByText('src/usage.ts')).toBeTruthy();
  });

  it('shows another stash when it is picked', async () => {
    await show();

    await fireEvent.click(screen.getByText('4f9d2c8 Projektliste sortieren'));

    await waitFor(() => expect(document.querySelector('.diff')?.textContent).toContain('toSorted'));
  });

  it('says that a project has no stashes', async () => {
    await show(withoutStashes);

    expect(screen.getByText(t('stashes.empty'))).toBeTruthy();
  });

  it('closes with Escape', async () => {
    const stashes = await show();

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(stashes.project).toBeNull();
  });

  it('closes with its button', async () => {
    const stashes = await show();

    await fireEvent.click(screen.getByLabelText(t('dialog.close')));

    expect(stashes.project).toBeNull();
  });

  it('names the session that made a stash, if one did', async () => {
    await show();

    expect(
      screen.getAllByText(t('stashes.origin', { title: 'Balken für den Verbrauch' })),
    ).toHaveLength(1);
  });
});
