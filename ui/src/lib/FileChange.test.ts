import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

import type { FileDiff } from './bridge';
import { createExampleBridge } from './bridge';
import FileChange from './FileChange.svelte';
import { createTranslate } from './i18n';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

const EDIT = '--- a/Makefile\n+++ b/Makefile\n@@ -4,1 +4,2 @@\n check:\n+help: ## Alle Befehle\n';

function show(diff: FileDiff | null | undefined, written = true) {
  const onShowCommand = vi.fn();
  render(FileChange, { props: { diff, written, locale: shell.locale, t, onShowCommand } });

  return onShowCommand;
}

function nothingDiffers(edits: FileDiff['edits'] = []): FileDiff {
  return {
    diff: '',
    language: '',
    image: null,
    missing: false,
    shortened: false,
    compared: true,
    edits,
  };
}

describe('FileChange', () => {
  it('shows how the file differs from the last commit', () => {
    show({
      diff: EDIT,
      language: '',
      image: null,
      missing: false,
      shortened: true,
      compared: true,
      edits: [],
    });

    expect(document.querySelector('.diff')?.textContent).toContain('help: ## Alle Befehle');
    expect(screen.getByText(t('files.diff.shortened'))).toBeTruthy();
  });

  it('shows a picture as it is now instead of its diff', () => {
    show({
      diff: 'Binary files a/bild.png and b/bild.png differ\n',
      language: '',
      image: 'data:image/png;base64,TWFu',
      missing: false,
      shortened: false,
      compared: true,
      edits: [],
    });

    expect(screen.getByAltText(t('files.picture')).getAttribute('src')).toBe(
      'data:image/png;base64,TWFu',
    );
    expect(document.body.textContent).not.toContain('Binary files');
  });

  it('shows a picture with the note above it if it does not differ from the last commit', () => {
    show({ ...nothingDiffers(), image: 'data:image/png;base64,TWFu' });

    expect(screen.getByAltText(t('files.picture'))).toBeTruthy();
    expect(screen.getByText(t('files.diff.committed'))).toBeTruthy();
  });

  it('shows a picture Git cannot compare with the note above it', () => {
    show({ ...nothingDiffers(), compared: false, image: 'data:image/png;base64,TWFu' });

    expect(screen.getByAltText(t('files.picture'))).toBeTruthy();
    expect(screen.getByText(t('files.diff.unknown'))).toBeTruthy();
  });

  it('says that a file Git cannot compare is gone', () => {
    show({ ...nothingDiffers(), compared: false, missing: true });

    expect(screen.getByText(t('file.missing'))).toBeTruthy();
    expect(screen.queryByText(t('files.diff.unknown'))).toBeNull();
  });

  it('says that Git cannot tell', () => {
    show(null);

    expect(screen.getByText(t('files.diff.unknown'))).toBeTruthy();
  });

  it('shows what the session wrote to a file Git cannot compare', () => {
    show({
      diff: '',
      language: '',
      image: null,
      missing: false,
      shortened: false,
      compared: false,
      edits: [{ toolId: 't1', atSeconds: null, diff: EDIT, shortened: false }],
    });

    expect(screen.getByText(t('files.diff.unknown'))).toBeTruthy();
    expect(screen.getByText(t('files.edits.title'))).toBeTruthy();
    expect(document.querySelector('.diff')?.textContent).toContain('help: ## Alle Befehle');
  });

  it('says of a file that was only read that nothing differs', () => {
    show(nothingDiffers(), false);

    expect(screen.getByText(t('files.diff.none'))).toBeTruthy();
  });

  it('explains why a file the session wrote to does not differ', () => {
    show(nothingDiffers());

    expect(screen.getByText(t('files.diff.committed'))).toBeTruthy();
    expect(screen.queryByText(t('files.edits.title'))).toBeNull();
  });

  it('shows what the session wrote when nothing differs any more, and leads to the command', async () => {
    const onShowCommand = show(
      nothingDiffers([{ toolId: 't5b', atSeconds: 1796562360, diff: EDIT, shortened: false }]),
    );

    expect(screen.getByText(t('files.edits.title'))).toBeTruthy();
    expect(document.querySelector('.diff')?.textContent).toContain('help: ## Alle Befehle');

    await fireEvent.click(screen.getByRole('button', { name: t('views.show_command') }));

    expect(onShowCommand).toHaveBeenCalledWith('t5b');
  });
});
