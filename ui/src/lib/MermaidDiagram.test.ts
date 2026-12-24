import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import AnswerText from './AnswerText.svelte';
import { createExampleBridge } from './bridge';
import { DIAGRAM_SAVE } from './diagramSave';
import { createTranslate } from './i18n';

const drawn = vi.hoisted(() => ({ fails: false }));
vi.mock('./mermaid', async (original) => ({
  ...(await original<typeof import('./mermaid')>()),
  drawMermaid: async (code: string) => {
    if (drawn.fails) throw new Error('Parse error on line 2');
    return { svg: `<svg><text>${code.split('\n')[0]}</text></svg>`, width: 400, height: 200 };
  },
}));

const picture = vi.hoisted(() => ({ blob: new Blob(['png'], { type: 'image/png' }) }));
vi.mock('./diagramImage', async (original) => ({
  ...(await original<typeof import('./diagramImage')>()),
  diagramPng: async () => picture.blob,
}));

/** A clipboard that takes pictures and texts, and what it was given. */
function clipboard(refuses = false) {
  const pictures: Record<string, Promise<Blob>>[] = [];
  const texts: string[] = [];
  vi.stubGlobal(
    'ClipboardItem',
    class {
      constructor(readonly parts: Record<string, Promise<Blob>>) {}
    },
  );
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      write: async (items: { parts: Record<string, Promise<Blob>> }[]) => {
        if (refuses) throw new Error('NotAllowedError');
        pictures.push(...items.map((item) => item.parts));
      },
      writeText: async (text: string) => {
        texts.push(text);
      },
    },
    configurable: true,
  });

  return { pictures, texts };
}

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
const ANSWER = 'Der Ablauf:\n```mermaid\nflowchart LR\n  A --> B\n```';

describe('Mermaid in an answer', () => {
  it('is drawn, and the switch shows its code and the diagram again', async () => {
    drawn.fails = false;
    render(AnswerText, { props: { text: ANSWER, t } });

    const diagram = await screen.findByRole('img', { name: t('diagram.kind.flowchart') });
    expect(diagram.innerHTML).toContain('<svg>');

    await fireEvent.click(screen.getByRole('button', { name: t('console.code.code') }));
    expect(screen.queryByRole('img', { name: t('diagram.kind.flowchart') })).toBeNull();
    expect(document.querySelector('code')?.textContent).toContain('A --> B');

    await fireEvent.click(screen.getByRole('button', { name: t('console.code.diagram') }));
    expect(await screen.findByRole('img', { name: t('diagram.kind.flowchart') })).toBeTruthy();
  });

  it('says why it cannot be drawn', async () => {
    drawn.fails = true;
    render(AnswerText, { props: { text: ANSWER, t } });

    const problem = await screen.findByRole('alert');
    expect(problem.textContent).toContain(t('console.code.diagram_failed'));
    expect(problem.textContent).toContain('Parse error on line 2');
  });

  it('stays code while the answer is still being written', () => {
    render(AnswerText, { props: { text: ANSWER, t, streaming: true } });

    expect(screen.queryByRole('button', { name: t('console.code.code') })).toBeNull();
    expect(document.querySelector('code')?.textContent).toContain('A --> B');
  });

  it('opens large, where it zooms and fits, and closes with Escape', async () => {
    drawn.fails = false;
    render(AnswerText, { props: { text: ANSWER, t } });
    await screen.findByRole('img', { name: t('diagram.kind.flowchart') });

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.open') }));
    const dialog = await screen.findByRole('dialog', { name: t('console.code.diagram') });
    const percent = () => dialog.querySelector('[role="status"]')?.textContent ?? '';
    const before = parseInt(percent(), 10);

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.larger') }));
    expect(parseInt(percent(), 10)).toBe(Math.round(before * 1.25));
    await fireEvent.keyDown(window, { key: '-' });
    expect(parseInt(percent(), 10)).toBe(before);
    await fireEvent.click(screen.getByRole('button', { name: t('diagram.actual') }));
    expect(percent()).toBe('100 %');
    expect(dialog.querySelector('.paper svg')).not.toBeNull();

    await fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('copies itself as a picture and its code as text, and saves its SVG and PNG', async () => {
    drawn.fails = false;
    const { pictures, texts } = clipboard();
    const save = { svg: vi.fn(async () => true), picture: vi.fn(async () => true) };
    render(AnswerText, { props: { text: ANSWER, t }, context: new Map([[DIAGRAM_SAVE, save]]) });
    await screen.findByRole('img', { name: t('diagram.kind.flowchart') });

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.copy') }));
    expect(await screen.findByRole('button', { name: t('diagram.copied') })).toBeTruthy();
    expect(await pictures[0]!['image/png']).toBe(picture.blob);

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.copy_source') }));
    expect(await screen.findByRole('button', { name: t('diagram.source_copied') })).toBeTruthy();
    expect(texts).toEqual(['flowchart LR\n  A --> B']);

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.save') }));
    expect(save.svg).toHaveBeenCalledWith(
      '<svg><text>flowchart LR</text></svg>',
      `${t('diagram.file_name')}.svg`,
    );

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.save_picture') }));
    await waitFor(() =>
      expect(save.picture).toHaveBeenCalledWith(picture.blob, `${t('diagram.file_name')}.png`),
    );
  });

  it('says when the SVG or the PNG could not be saved', async () => {
    drawn.fails = false;
    render(AnswerText, {
      props: { text: ANSWER, t },
      context: new Map([[DIAGRAM_SAVE, { svg: async () => null, picture: async () => null }]]),
    });
    await screen.findByRole('img', { name: t('diagram.kind.flowchart') });

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.save') }));
    expect((await screen.findByRole('alert')).textContent?.trim()).toBe(t('diagram.save_failed'));

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.save_picture') }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent?.trim()).toBe(t('diagram.save_picture_failed')),
    );
  });

  it('says when the clipboard does not take the picture', async () => {
    drawn.fails = false;
    clipboard(true);
    render(AnswerText, { props: { text: ANSWER, t } });
    await screen.findByRole('img', { name: t('diagram.kind.flowchart') });

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.copy') }));

    expect((await screen.findByRole('alert')).textContent?.trim()).toBe(t('diagram.copy_failed'));
    expect(screen.queryByRole('button', { name: t('diagram.copied') })).toBeNull();
  });

  it('has no save button without a way to save', async () => {
    drawn.fails = false;
    render(AnswerText, { props: { text: ANSWER, t } });
    await screen.findByRole('img', { name: t('diagram.kind.flowchart') });

    expect(screen.queryByRole('button', { name: t('diagram.save') })).toBeNull();
    expect(screen.queryByRole('button', { name: t('diagram.save_picture') })).toBeNull();
    expect(screen.queryByRole('button', { name: t('drawing.paper') })).toBeNull();
    expect(screen.getByRole('button', { name: t('diagram.copy') })).toBeTruthy();
  });

  it('cuts a high diagram, and "Ganz ansehen" opens it large', async () => {
    drawn.fails = false;
    const high = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(1200);
    const room = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(420);
    render(AnswerText, { props: { text: ANSWER, t } });

    await fireEvent.click(await screen.findByRole('button', { name: t('diagram.whole') }));

    expect(await screen.findByRole('dialog', { name: t('console.code.diagram') })).toBeTruthy();
    high.mockRestore();
    room.mockRestore();
  });

  it('names the kind of diagram in its head', async () => {
    drawn.fails = false;
    render(AnswerText, { props: { text: ANSWER, t } });

    expect(screen.getByText(t('diagram.kind.flowchart'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('diagram.whole') })).toBeNull();
  });
});
