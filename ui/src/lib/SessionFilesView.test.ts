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
  const onShowCommand = vi.fn();
  const onSearch = vi.fn();
  render(SessionFilesView, {
    props: { files, locale: 'de', t, onShowCommand, onOpenFile, onSearch },
  });

  return { bridge, files, onOpenFile, onShowCommand, onSearch };
}

/** Narrows the list with the button of this text and count. */
async function filterBy(text: string, count: number) {
  const filters = within(screen.getByRole('group', { name: t('files.filter.label') }));
  await fireEvent.click(filters.getByRole('button', { name: new RegExp(`^${text}\\s*${count}$`) }));
}

function projectFilter(): HTMLElement {
  const filters = within(screen.getByRole('group', { name: t('files.filter.label') }));
  return filters.getByRole('button', { name: t('files.filter.project') });
}

const BRANCH = t('files.filter.branch', { name: 'main' });

function listed(): (string | null)[] {
  return [...document.querySelectorAll('.file .name')].map((name) => name.textContent);
}

/** The mark at the end of a file's row, where its menu is. */
function letter(name: string): string | null | undefined {
  return row(name).closest('li')!.querySelector('.end .letter')?.textContent?.trim();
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
    expect(screen.queryByText('Makefile', { selector: '.name' })).toBeNull();
    await filterBy(t('files.filter.read'), 1);
    expect(row('Makefile').textContent).toContain(t('files.action.read'));
  });

  it('walks the marked file of the tree with the arrow keys', async () => {
    const { files } = await show();
    const marked = () => document.querySelector<HTMLElement>('.file[aria-current="true"]')!;
    const names = listed();
    const first = files.selectedPath;
    const start = names.findIndex((name) => marked().textContent?.includes(name ?? ''));

    await fireEvent.keyDown(marked(), { key: 'ArrowUp' });
    await waitFor(() => expect(marked().textContent).toContain(names[start - 1]!));
    expect(document.activeElement).toBe(marked());

    await fireEvent.keyDown(marked(), { key: 'ArrowDown' });
    await waitFor(() => expect(files.selectedPath).toBe(first));
  });

  it('names the other session that wrote to a file', async () => {
    await show();
    await filterBy(t('files.filter.changed'), 4);

    expect(row('README.md').textContent).toContain(
      t('files.conflict', { sessions: 'Schreib Tests für die Projektliste' }),
    );
    expect(row('docker-compose.yml').textContent).not.toContain('Schreib Tests');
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
    await filterBy(t('files.filter.read'), 1);

    await waitFor(() => expect(screen.getByText(t('files.diff.none'))).toBeTruthy());
  });

  it('shows what the session wrote to a file whose change is committed already', async () => {
    const { onShowCommand } = await show();
    await filterBy(t('files.filter.changed'), 4);

    await fireEvent.click(row('docker-compose.yml'));

    await waitFor(() => expect(screen.getByText(t('files.diff.committed'))).toBeTruthy());
    expect(screen.getByText(t('files.edits.title'))).toBeTruthy();
    expect(document.querySelector('.diff')?.textContent).toContain('tty: true');

    await fireEvent.click(screen.getByRole('button', { name: t('views.show_command') }));

    expect(onShowCommand).toHaveBeenCalledWith('t5b');
  });

  it('lists the files only Git names as changed with a note', async () => {
    await show();
    await filterBy(t('files.filter.changed'), 4);
    expect(screen.queryByText('CHANGELOG.md', { selector: '.name' })).toBeNull();

    await filterBy(t('files.filter.uncommitted'), 6);
    await fireEvent.click(row('CHANGELOG.md'));

    await waitFor(() =>
      expect(document.querySelector('.diff')?.textContent).toContain('Befehle des Makefiles'),
    );
    expect(letter('CHANGELOG.md')).toBe('M');
    expect(screen.getByText(t('files.other_hint'))).toBeTruthy();
  });

  it('hides the files Git ignores until the user asks for them', async () => {
    await show();
    await filterBy(t('files.filter.read'), 1);
    const ignored = screen.getByRole('button', {
      name: new RegExp(`^${t('files.filter.ignored')}\\s*1$`),
    });

    expect(screen.queryByText('build.log', { selector: '.name' })).toBeNull();
    expect(ignored.getAttribute('aria-pressed')).toBe('false');

    await fireEvent.click(ignored);

    expect(row('build.log')).toBeTruthy();
    expect(ignored.getAttribute('aria-pressed')).toBe('true');
  });

  it('opens the picked file at the change that is looked at', async () => {
    const { onOpenFile } = await show();
    await fireEvent.click(row('README.md'));

    await fireEvent.click(screen.getByRole('button', { name: t('files.edit') }));

    expect(onOpenFile).toHaveBeenCalledWith(
      README,
      PROJECT,
      expect.objectContaining({ from: expect.any(Number) }),
    );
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
    // It is level with the last commit, so only what the session changed still lists it.
    await waitFor(() => expect(screen.queryByText('README.md', { selector: '.name' })).toBeNull());
    await filterBy(t('files.filter.changed'), 4);
    expect(row('README.md').textContent).toContain(t('files.git.unchanged'));
    await fireEvent.click(row('README.md'));
    expect(screen.queryByRole('button', { name: t('files.discard.open') })).toBeNull();
  });

  it('keeps the change when the user cancels', async () => {
    const { bridge } = await show();
    const discard = vi.spyOn(bridge, 'discardFileChange');
    await fireEvent.click(row('README.md'));
    await fireEvent.click(screen.getByRole('button', { name: t('files.discard.open') }));

    await fireEvent.click(screen.getByRole('button', { name: t('dialog.cancel') }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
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

  it('shows the project for a session that has touched no file', async () => {
    await show('beispiel-3');

    expect(projectFilter().getAttribute('aria-pressed')).toBe('true');
    expect(row('Cargo.toml')).toBeTruthy();
    expect(screen.getByText(t('files.pick'))).toBeTruthy();
  });

  it('lists all files of the project with its folders closed', async () => {
    const { onSearch } = await show('beispiel-3');

    expect(screen.queryByText('limits.rs', { selector: '.name' })).toBeNull();
    expect(letter('CHANGELOG.md')?.trim()).toBe('M');
    expect(letter('Cargo.toml')).toBeUndefined();
    // The icon comes first; the mark for Git stands at the end, where the menu is.
    expect(row('CHANGELOG.md').firstElementChild?.tagName).toBe('IMG');
    expect(row('CHANGELOG.md').querySelector('.letter')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'crates/tower-core/src' }));
    expect(await screen.findByText('limits.rs', { selector: '.name' })).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: new RegExp(t('files.search')) }));
    expect(onSearch).toHaveBeenCalledOnce();
  });

  it('shows what a file of the project holds, and how it differs on request', async () => {
    await show();
    await fireEvent.click(row('README.md'));
    await fireEvent.click(projectFilter());

    const diff = await screen.findByRole('radio', { name: t('files.show_diff') });
    expect(document.querySelector('.diff')).toBeNull();
    expect(screen.queryByRole('button', { name: t('files.discard.open') })).toBeNull();
    await fireEvent.click(diff);
    await waitFor(() => expect(document.querySelector('.diff')).toBeTruthy());

    await fireEvent.click(row('Cargo.toml'));
    await waitFor(() => expect(document.querySelector('.numbers')).toBeTruthy());
    expect(screen.queryByRole('radio', { name: t('files.show_diff') })).toBeNull();
  });

  it('shows a Markdown file of the project as a document or as its source', async () => {
    const { files } = await show();
    await files.openInProject('docs/befehle.md');

    expect(await screen.findByRole('heading', { name: 'Befehle' })).toBeTruthy();
    await fireEvent.click(screen.getByRole('radio', { name: t('file.source') }));

    await waitFor(() => expect(document.querySelector('.numbers')).toBeTruthy());
  });

  it('marks each file with a letter for what the session did to it', async () => {
    await show();

    expect(letter('README.md')).toBe('M');
    expect(letter('befehle.md')).toBe('N');
    expect(letter('notizen.txt')).toBe('D');
    await filterBy(t('files.filter.read'), 1);
    expect(letter('Makefile')).toBe('·');
  });

  it('narrows from what is not committed to what the session changed and to what it read', async () => {
    const { files } = await show();

    expect(listed()).toHaveLength(6);
    expect(listed()).toContain('CHANGELOG.md');

    await filterBy(t('files.filter.changed'), 4);
    expect(listed()).toEqual(['befehle.md', 'docker-compose.yml', 'notizen.txt', 'README.md']);
    expect(files.selected?.shownPath).toBe('README.md');

    await filterBy(t('files.filter.read'), 1);

    expect(listed()).toEqual(['Makefile']);
    expect(files.selected?.shownPath).toBe('Makefile');
  });

  it('narrows the files to those that still differ from the last commit', async () => {
    await show();

    await filterBy(t('files.filter.uncommitted'), 6);

    expect(listed()).toEqual([
      'skizze.svg',
      'befehle.md',
      'ProjectList.test.ts',
      'CHANGELOG.md',
      'notizen.txt',
      'README.md',
    ]);
  });

  it('shows everything the branch changed, also what is committed', async () => {
    await show();

    await filterBy(BRANCH, 7);
    await fireEvent.click(row('Makefile'));

    await waitFor(() =>
      expect(document.querySelector('.diff')?.textContent).toContain('Zeigt alle Befehle'),
    );
    expect(letter('Makefile')).toBe('M');
    expect(screen.queryByText('docker-compose.yml', { selector: '.name' })).toBeNull();
  });

  it('offers no discard next to the comparison with the branch', async () => {
    await show();
    const discard = () => screen.queryByRole('button', { name: t('files.discard.open') });
    expect(discard()).toBeTruthy();

    await filterBy(BRANCH, 7);

    expect(discard()).toBeNull();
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

  it('switches a file of the list from its diff to what it holds, as a document', async () => {
    await show();
    await fireEvent.click(row('befehle.md'));
    const choice = within(screen.getByRole('radiogroup', { name: t('files.content_or_diff') }));
    const diff = choice.getByRole('radio', { name: t('files.show_diff') });
    expect(diff.getAttribute('aria-checked')).toBe('true');

    await fireEvent.click(choice.getByRole('radio', { name: t('files.show_content') }));

    expect(await screen.findByRole('heading', { name: 'Befehle' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: t('file.view_label') })).toBeTruthy();
  });

  it('offers no content for a file that is gone', async () => {
    await show();
    await fireEvent.click(row('notizen.txt'));

    await waitFor(() =>
      expect(screen.getByText('notizen.txt', { selector: 'strong' })).toBeTruthy(),
    );
    expect(screen.queryByRole('radiogroup', { name: t('files.content_or_diff') })).toBeNull();
  });

  it('reads the files again with the button for it', async () => {
    const { bridge } = await show();
    const loadSessionFiles = vi.spyOn(bridge, 'loadSessionFiles');

    await fireEvent.click(screen.getByRole('button', { name: t('files.reload') }));

    expect(loadSessionFiles).toHaveBeenCalledWith('beispiel-1');
  });
});
