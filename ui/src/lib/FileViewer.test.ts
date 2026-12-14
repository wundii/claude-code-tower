import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge } from './bridge';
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

  it('opens the file in the editor', async () => {
    const file = await show();
    const openInEditor = vi.spyOn(file, 'openInEditor').mockResolvedValue();

    await fireEvent.click(screen.getByLabelText(t('editor.open')));

    expect(openInEditor).toHaveBeenCalledWith('/work/tower/src/usage.rs', null);
  });

  describe('with a Markdown file', () => {
    const markdown =
      '---\nname: release\n---\n\n# Befehle\n\n- [x] `make dev`\n\n| a | b |\n|---|---|\n| 1 | 2 |\n';

    async function showMarkdown(text = markdown, overrides: Partial<Bridge> = {}) {
      const file = new FileViewState({
        ...bridge,
        loadFile: async (path) => ({
          kind: 'text',
          path,
          text,
          language: 'markdown',
          shortened: false,
        }),
        ...overrides,
      });
      await file.open('/work/tower/docs/befehle.md', null);
      render(FileViewer, { props: { file, locale: shell.locale, t } });
    }

    it('shows the document the file describes', async () => {
      await showMarkdown();

      expect(screen.getByRole('heading', { name: 'Befehle' })).toBeTruthy();
      expect(screen.getByRole('table')).toBeTruthy();
      expect(screen.getByRole('checkbox')).toBeTruthy();
    });

    it('shows the pictures the document names', async () => {
      const loadFileImage = vi.fn(async () => 'data:image/png;base64,TWFu');

      await showMarkdown('![Das Fenster](bilder/fenster.png)', { loadFileImage });

      const picture = await screen.findByRole('img', { name: 'Das Fenster' });
      expect(picture.getAttribute('src')).toBe('data:image/png;base64,TWFu');
      expect(loadFileImage).toHaveBeenCalledWith(
        'bilder/fenster.png',
        '/work/tower/docs/befehle.md',
      );
    });

    it('shows the description of a picture there is none of', async () => {
      const loadFileImage = vi.fn(async () => null);

      await showMarkdown('![Das Fenster](bilder/fehlt.png)', { loadFileImage });

      await vi.waitFor(() => expect(loadFileImage).toHaveBeenCalled());
      expect(screen.getByText('Das Fenster').getAttribute('title')).toBe('bilder/fehlt.png');
      expect(screen.queryByRole('img')).toBeNull();
    });

    it('shows the description of a picture that could not be loaded', async () => {
      const loadFileImage = vi.fn(() => Promise.reject(new Error('gone')));

      await showMarkdown('![Das Fenster](bilder/fenster.png)', { loadFileImage });

      await vi.waitFor(() => expect(loadFileImage).toHaveBeenCalled());
      expect(await screen.findByText('Das Fenster')).toBeTruthy();
      expect(screen.queryByRole('img')).toBeNull();
    });

    it('shows the settings at the start apart from the document', async () => {
      await showMarkdown();

      expect(screen.getByLabelText(t('file.front_matter')).textContent).toContain('name: release');
      expect(screen.queryByRole('heading', { name: /name: release/ })).toBeNull();
    });

    it('shows the source on demand and the document again', async () => {
      await showMarkdown();

      await fireEvent.click(screen.getByRole('button', { name: t('file.source') }));
      expect(screen.queryByRole('heading', { name: 'Befehle' })).toBeNull();
      expect(document.body.textContent).toContain('# Befehle');

      await fireEvent.click(screen.getByRole('button', { name: t('file.preview') }));
      expect(screen.getByRole('heading', { name: 'Befehle' })).toBeTruthy();
    });
  });

  it('offers no document view for a file that is no Markdown', async () => {
    await show();

    expect(screen.queryByRole('button', { name: t('file.preview') })).toBeNull();
  });
});
