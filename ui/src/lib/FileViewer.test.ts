import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { FileViewState } from './fileView.svelte';
import FileViewer from './FileViewer.svelte';
import { createTranslate } from './i18n';

const bridge = createExampleBridge();
const shell = await bridge.loadAppShell();
const t = createTranslate(shell.texts);

async function show(path = '/work/tower/src/usage.rs') {
  const file = new FileViewState(bridge);
  await file.open(path, null);
  render(FileViewer, { props: { file, locale: shell.locale, t } });

  return file;
}

describe('FileViewer', () => {
  it('shows the name of the file and the folder it is in', async () => {
    await show();

    expect(screen.getByRole('heading', { name: 'usage.rs' })).toBeTruthy();
    expect(screen.getByText('/work/tower/src/')).toBeTruthy();
  });

  it('shows the text of the file', async () => {
    await show();

    expect(document.querySelector('code')?.textContent).toContain('pub struct Limit');
  });

  it('counts the lines in front of the text', async () => {
    const file = await show();
    const lines = file.view?.kind === 'text' ? file.view.text.trimEnd().split('\n').length : 0;

    const numbers = document.querySelector('pre.numbers')?.textContent?.split('\n');

    expect(numbers?.[0]).toBe('1');
    expect(numbers?.at(-1)).toBe(`${lines}`);
  });

  it('says that a file is missing', async () => {
    await show('/work/fehlt.txt');

    expect(screen.getByText(t('file.missing'))).toBeTruthy();
  });

  it('puts the focus on its button without scrolling what it slides into', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    await show();

    expect(document.activeElement?.textContent).toContain(t('console.tool.back'));
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it('closes with its button', async () => {
    const file = await show();

    await fireEvent.click(screen.getByRole('button', { name: t('console.tool.back') }));

    expect(file.path).toBeNull();
  });

  it('closes with Escape', async () => {
    const file = await show();

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(file.path).toBeNull();
  });

  it('offers no document view for a file that is no Markdown', async () => {
    await show();

    expect(screen.queryByRole('button', { name: t('file.preview') })).toBeNull();
  });

  it('marks all places of a change and begins at the first', async () => {
    const bridge = createExampleBridge();
    vi.spyOn(bridge, 'loadFile').mockResolvedValue({
      kind: 'text',
      path: '/work/a.txt',
      text: 'a\nb\nc\nd\ne\nf\ng\n',
      language: '',
      shortened: false,
    });
    const file = new FileViewState(bridge);
    await file.open('/work/a.txt', null, {
      from: 2,
      lines: ['b'],
      others: [{ from: 5, lines: ['e', 'f'] }],
    });

    render(FileViewer, { props: { file, locale: 'de', t } });

    await waitFor(() => expect(document.querySelectorAll('.marked')).toHaveLength(2));
    const marked = [...document.querySelectorAll('.marked')].map((band) => band.textContent);
    expect(marked).toEqual(['2', '5\n6']);
    expect(document.querySelector('.numbers')?.textContent).toBe('123\n45\n67');
  });

  it('marks the lines it was opened at, also in a Markdown file', async () => {
    const bridge = createExampleBridge();
    vi.spyOn(bridge, 'loadFile').mockResolvedValue({
      kind: 'text',
      path: '/work/notes.md',
      text: '# Eins\n\nzwei\ndrei\nvier\n',
      language: 'markdown',
      shortened: false,
    });
    const file = new FileViewState(bridge);
    await file.open('/work/notes.md', null, { from: 2, lines: ['zwei', 'drei'] });

    render(FileViewer, { props: { file, locale: 'de', t } });

    await waitFor(() => expect(document.querySelector('.marked')?.textContent).toBe('3\n4'));
    expect(document.querySelector('.numbers')?.textContent).toBe('1\n23\n45');
  });

  it('searches in the file with Strg+F, steps through the places and closes with Escape', async () => {
    const file = await show();
    const text = file.view?.kind === 'text' ? file.view.text.toLowerCase() : '';
    const total = text.split('limit').length - 1;
    expect(total).toBeGreaterThan(1);

    await fireEvent.keyDown(window, { key: 'f', ctrlKey: true });
    const field = screen.getByRole('searchbox', { name: t('file.search.field') });
    expect(document.activeElement).toBe(field);
    await fireEvent.input(field, { target: { value: 'Limit' } });
    const count = (current: number) =>
      t('search.session.count', { current: `${current}`, total: `${total}` });
    await waitFor(() => expect(screen.getByRole('status').textContent?.trim()).toBe(count(1)));

    await fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.getByRole('status').textContent?.trim()).toBe(count(2));
    await fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });
    await fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });
    expect(screen.getByRole('status').textContent?.trim()).toBe(count(total));

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('search')).toBeNull();
    expect(file.path).not.toBeNull();
  });

  it('says when the text stands nowhere in the file', async () => {
    await show();

    await fireEvent.keyDown(window, { key: 'f', ctrlKey: true });
    await fireEvent.input(screen.getByRole('searchbox', { name: t('file.search.field') }), {
      target: { value: 'gibt es nicht' },
    });

    await waitFor(() =>
      expect(screen.getByRole('status').textContent?.trim()).toBe(t('search.session.none')),
    );
  });
});
