import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import SessionFilesView from './SessionFilesView.svelte';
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
  const onShowCommand = vi.fn();
  render(SessionFilesView, {
    props: { files, locale: 'de', t, onShowCommand, onOpenFile, onOpenInEditor },
  });

  return { bridge, files, onOpenFile, onOpenInEditor, onShowCommand };
}

function row(name: string): HTMLElement {
  return screen.getByText(name, { selector: '.name' }).closest('button')!;
}

describe('SessionFilesView', () => {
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
      expect(document.querySelector('.diff')?.textContent).toContain('Auf dem Host ist nur Docker'),
    );
  });

  it('says that a file does not differ from the last commit', async () => {
    await show();

    expect(screen.getByText(t('files.diff.none'))).toBeTruthy();
  });

  it('shows what the session wrote to a file whose change is committed already', async () => {
    const { onShowCommand } = await show();

    await fireEvent.click(row('docker-compose.yml'));

    await waitFor(() => expect(screen.getByText(t('files.diff.committed'))).toBeTruthy());
    expect(screen.getByText(t('files.edits.title'))).toBeTruthy();
    expect(document.querySelector('.diff')?.textContent).toContain('tty: true');

    await fireEvent.click(screen.getByRole('button', { name: t('views.show_command') }));

    expect(onShowCommand).toHaveBeenCalledWith('t5b');
  });

  it('lists the files only Git names as changed, apart and with a note', async () => {
    await show();

    expect(row('CHANGELOG.md').querySelector('.letter')?.textContent).toBe('?');

    await fireEvent.click(row('CHANGELOG.md'));

    await waitFor(() =>
      expect(document.querySelector('.diff')?.textContent).toContain('Befehle des Makefiles'),
    );
    expect(screen.getByText(t('files.other_hint'))).toBeTruthy();

    const filters = within(screen.getByRole('group', { name: t('files.filter.label') }));
    await fireEvent.click(
      filters.getByRole('button', { name: new RegExp(`^${t('files.filter.git')}\\s*3$`) }),
    );

    expect(screen.queryByText('README.md', { selector: '.name' })).toBeNull();
    expect(row('CHANGELOG.md')).toBeTruthy();
  });

  it('hides the files Git ignores until the user asks for them', async () => {
    await show();
    const ignored = screen.getByRole('button', {
      name: new RegExp(`^${t('files.filter.ignored')}\\s*1$`),
    });

    expect(screen.queryByText('build.log', { selector: '.name' })).toBeNull();
    expect(ignored.getAttribute('aria-pressed')).toBe('false');

    await fireEvent.click(ignored);

    expect(row('build.log')).toBeTruthy();
    expect(ignored.getAttribute('aria-pressed')).toBe('true');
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

  it('marks each file with a letter for what the session did to it', async () => {
    await show();

    const letter = (name: string) => row(name).querySelector('.letter')?.textContent;
    expect(letter('README.md')).toBe('M');
    expect(letter('befehle.md')).toBe('N');
    expect(letter('notizen.txt')).toBe('D');
    expect(letter('Makefile')).toBe('·');
  });

  it('narrows the files to the changed and to the read ones', async () => {
    await show();
    const filters = within(screen.getByRole('group', { name: t('files.filter.label') }));
    expect(
      filters.getByRole('button', { name: new RegExp(`^${t('files.filter.all')}\\s*8$`) }),
    ).toBeTruthy();

    await fireEvent.click(
      filters.getByRole('button', { name: new RegExp(`^${t('files.filter.read')}\\s*1$`) }),
    );

    expect(screen.queryByText('README.md', { selector: '.name' })).toBeNull();
    expect(row('Makefile')).toBeTruthy();

    await fireEvent.click(
      filters.getByRole('button', { name: new RegExp(`^${t('files.filter.changed')}\\s*4$`) }),
    );

    expect(screen.queryByText('Makefile', { selector: '.name' })).toBeNull();
    expect(row('README.md')).toBeTruthy();
  });

  it('narrows the files to those that still differ from the last commit', async () => {
    await show();
    const filters = within(screen.getByRole('group', { name: t('files.filter.label') }));

    await fireEvent.click(
      filters.getByRole('button', {
        name: new RegExp(`^${t('files.filter.uncommitted')}\\s*6$`),
      }),
    );

    expect(row('README.md')).toBeTruthy();
    expect(row('befehle.md')).toBeTruthy();
    expect(row('notizen.txt')).toBeTruthy();
    expect(row('CHANGELOG.md')).toBeTruthy();
    expect(screen.queryByText('Makefile', { selector: '.name' })).toBeNull();
    expect(screen.queryByText('docker-compose.yml', { selector: '.name' })).toBeNull();
  });

  it('counts the lines that came and went above the diff', async () => {
    await show();

    await fireEvent.click(row('README.md'));

    await waitFor(() => expect(document.querySelector('.lines')?.textContent).toMatch(/\+\d+/));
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

  it('lets the line between tree and diff be moved', async () => {
    await show();
    const line = screen.getByRole('button', { name: t('views.resize') });
    const tree = document.querySelector<HTMLElement>('.view-list')!;
    expect(tree.style.width).toBe('380px');

    await fireEvent.keyDown(line, { key: 'ArrowRight' });

    expect(tree.style.width).toBe('396px');
  });

  it('copies the whole path of a file from its menu', async () => {
    await show();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

    await fireEvent.click(
      screen.getByRole('button', { name: t('files.menu', { name: 'README.md' }) }),
    );
    await fireEvent.click(screen.getByRole('menuitem', { name: t('files.copy_path') }));

    expect(writeText).toHaveBeenCalledWith(README);
    vi.unstubAllGlobals();
  });
});
