import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import SessionFilesDialog from './SessionFilesDialog.svelte';
import { SessionFilesState } from './sessionFiles.svelte';

const README = '/home/beispiel/Projekte/claude-code-tower/README.md';
const PROJECT = '/home/beispiel/Projekte/claude-code-tower';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

async function show(sessionId = 'beispiel-1') {
  const bridge = createExampleBridge();
  const sessions = await bridge.listSessions();
  const session = sessions.find((candidate) => candidate.id === sessionId)!;
  const files = new SessionFilesState(bridge);
  await files.open(session, 'Makefile');
  const onOpenFile = vi.fn();
  const onOpenInEditor = vi.fn();
  render(SessionFilesDialog, { props: { files, t, onOpenFile, onOpenInEditor } });

  return { bridge, files, onOpenFile, onOpenInEditor };
}

function row(name: string): HTMLElement {
  return screen.getByText(name, { selector: '.name' }).closest('button')!;
}

describe('SessionFilesDialog', () => {
  it('lists the files with what the session did and what Git says', async () => {
    await show();

    expect(row('README.md').textContent).toContain(t('files.action.changed'));
    expect(row('README.md').textContent).toContain(t('files.git.modified'));
    expect(row('befehle.md').textContent).toContain(t('files.action.created'));
    expect(row('befehle.md').textContent).toContain(t('files.git.untracked'));
    expect(row('notizen.txt').textContent).toContain(t('files.action.deleted'));
    expect(row('Makefile').textContent).toContain(t('files.action.read'));
  });

  it('names the other session that wrote to a file', async () => {
    await show();

    expect(row('README.md').textContent).toContain(
      t('files.conflict', { sessions: 'Schreib Tests für die Projektliste' }),
    );
    expect(row('Makefile').textContent).not.toContain('Schreib Tests');
  });

  it('shows the diff of the file that is picked', async () => {
    await show();

    await fireEvent.click(row('README.md'));

    await waitFor(() =>
      expect(document.querySelector('pre')?.textContent).toContain('Auf dem Host ist nur Docker'),
    );
  });

  it('says that a file does not differ from the last commit', async () => {
    await show();

    expect(screen.getByText(t('files.diff.none'))).toBeTruthy();
  });

  it('shows the picked file in Tower and opens it in the editor', async () => {
    const { onOpenFile, onOpenInEditor } = await show();
    await fireEvent.click(row('README.md'));

    await fireEvent.click(screen.getByRole('button', { name: t('files.view') }));
    await fireEvent.click(screen.getByRole('button', { name: t('editor.open') }));

    expect(onOpenFile).toHaveBeenCalledWith(README, PROJECT);
    expect(onOpenInEditor).toHaveBeenCalledWith(README, PROJECT);
  });

  it('asks before it discards a change and names the file', async () => {
    const { bridge } = await show();
    const discard = vi.spyOn(bridge, 'discardFileChange');
    await fireEvent.click(row('README.md'));

    await fireEvent.click(screen.getByRole('button', { name: t('files.discard.open') }));

    expect(
      screen.getByRole('alertdialog', { name: t('files.discard.confirm', { path: 'README.md' }) }),
    ).toBeTruthy();
    expect(discard).not.toHaveBeenCalled();
  });

  it('discards the change once the user confirms', async () => {
    const { bridge } = await show();
    const discard = vi.spyOn(bridge, 'discardFileChange');
    await fireEvent.click(row('README.md'));
    await fireEvent.click(screen.getByRole('button', { name: t('files.discard.open') }));

    await fireEvent.click(screen.getByRole('button', { name: t('files.discard.yes') }));

    expect(discard).toHaveBeenCalledWith('beispiel-1', README);
    await waitFor(() => expect(row('README.md').textContent).toContain(t('files.git.unchanged')));
    expect(screen.queryByRole('button', { name: t('files.discard.open') })).toBeNull();
  });

  it('keeps the change when the user cancels', async () => {
    const { bridge } = await show();
    const discard = vi.spyOn(bridge, 'discardFileChange');
    await fireEvent.click(row('README.md'));
    await fireEvent.click(screen.getByRole('button', { name: t('files.discard.open') }));

    await fireEvent.click(screen.getByRole('button', { name: t('dialog.cancel') }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(discard).not.toHaveBeenCalled();
  });

  it('offers no discard for a file Git does not know, and says why', async () => {
    await show();

    await fireEvent.click(row('befehle.md'));

    expect(screen.queryByRole('button', { name: t('files.discard.open') })).toBeNull();
    expect(screen.getByText(t('files.discard.new_file'))).toBeTruthy();
  });

  it('does not let a change be discarded while the session works', async () => {
    await show('beispiel-2');
    await fireEvent.click(row('README.md'));

    const discard = screen.getByRole('button', { name: t('files.discard.open') });

    expect((discard as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(t('files.discard.at_work'))).toBeTruthy();
  });

  it('says that a session has touched no file', async () => {
    await show('beispiel-3');

    expect(screen.getByText(t('files.empty'))).toBeTruthy();
  });

  it('closes on Escape, but not while the question is open', async () => {
    const { files } = await show();
    await fireEvent.click(row('README.md'));
    await fireEvent.click(screen.getByRole('button', { name: t('files.discard.open') }));

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(files.sessionId).toBe('beispiel-1');
    expect(files.asking).toBeNull();
    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(files.sessionId).toBeNull();
  });

  it('shows the files as a tree under the project folder and closes a folder on a click', async () => {
    await show();

    expect(screen.getByText('claude-code-tower')).toBeTruthy();
    const docs = screen.getByRole('button', { name: 'docs' });
    expect(docs.getAttribute('aria-expanded')).toBe('true');

    await fireEvent.click(docs);

    expect(docs.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('befehle.md', { selector: '.name' })).toBeNull();
    expect(screen.getByText('README.md', { selector: '.name' })).toBeTruthy();
  });
});
