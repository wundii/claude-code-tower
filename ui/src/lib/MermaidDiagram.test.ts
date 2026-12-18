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

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
const ANSWER = 'Der Ablauf:\n```mermaid\nflowchart LR\n  A --> B\n```';

describe('Mermaid in an answer', () => {
  it('is drawn, and the switch shows its code and the diagram again', async () => {
    drawn.fails = false;
    render(AnswerText, { props: { text: ANSWER, t } });

    const diagram = await screen.findByRole('img', { name: t('console.code.diagram') });
    expect(diagram.innerHTML).toContain('<svg>');

    await fireEvent.click(screen.getByRole('button', { name: t('console.code.code') }));
    expect(screen.queryByRole('img', { name: t('console.code.diagram') })).toBeNull();
    expect(document.querySelector('code')?.textContent).toContain('A --> B');

    await fireEvent.click(screen.getByRole('button', { name: t('console.code.diagram') }));
    expect(await screen.findByRole('img', { name: t('console.code.diagram') })).toBeTruthy();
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
    await screen.findByRole('img', { name: t('console.code.diagram') });

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.open') }));
    const dialog = await screen.findByRole('dialog', { name: t('console.code.diagram') });
    const percent = () => dialog.querySelector('[role="status"]')?.textContent ?? '';
    const before = parseInt(percent(), 10);

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.larger') }));
    expect(parseInt(percent(), 10)).toBe(Math.round(before * 1.25));
    await fireEvent.keyDown(window, { key: '-' });
    expect(parseInt(percent(), 10)).toBe(before);
    expect(dialog.querySelector('.paper svg')).not.toBeNull();

    await fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('copies its SVG and saves it where the user says', async () => {
    drawn.fails = false;
    const written = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: written },
      configurable: true,
    });
    const save = vi.fn(async () => true);
    render(AnswerText, { props: { text: ANSWER, t }, context: new Map([[DIAGRAM_SAVE, save]]) });
    await screen.findByRole('img', { name: t('console.code.diagram') });

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.copy') }));
    expect(written).toHaveBeenCalledWith('<svg><text>flowchart LR</text></svg>');
    expect(await screen.findByRole('button', { name: t('diagram.copied') })).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.save') }));
    expect(save).toHaveBeenCalledWith('<svg><text>flowchart LR</text></svg>');
  });

  it('says when the SVG could not be saved, and offers no saving where nobody can', async () => {
    drawn.fails = false;
    render(AnswerText, {
      props: { text: ANSWER, t },
      context: new Map([[DIAGRAM_SAVE, async () => null]]),
    });
    await screen.findByRole('img', { name: t('console.code.diagram') });

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.save') }));
    expect((await screen.findByRole('alert')).textContent).toBe(t('diagram.save_failed'));
  });

  it('has no save button without a way to save', async () => {
    drawn.fails = false;
    render(AnswerText, { props: { text: ANSWER, t } });
    await screen.findByRole('img', { name: t('console.code.diagram') });

    expect(screen.queryByRole('button', { name: t('diagram.save') })).toBeNull();
    expect(screen.getByRole('button', { name: t('diagram.copy') })).toBeTruthy();
  });
});
