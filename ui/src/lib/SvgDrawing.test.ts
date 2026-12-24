import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import AnswerText from './AnswerText.svelte';
import { createExampleBridge } from './bridge';
import { DIAGRAM_SAVE } from './diagramSave';
import { createTranslate } from './i18n';

const png = vi.hoisted(() => ({
  blob: new Blob(['png'], { type: 'image/png' }),
  grounds: [] as string[],
}));
vi.mock('./diagramImage', async (original) => ({
  ...(await original<typeof import('./diagramImage')>()),
  diagramPng: async (_diagram: unknown, ground: string) => {
    png.grounds.push(ground);
    return png.blob;
  },
}));

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
const answer = (code: string, language = 'svg') => `Hier:\n\`\`\`${language}\n${code}\n\`\`\``;
const PLAN =
  '<svg viewBox="0 0 400 300"><title>Grundriss</title><script>1</script><rect width="9" height="9"/></svg>';

describe('an svg block in an answer', () => {
  it('is shown as an image, never as part of the page', () => {
    render(AnswerText, { props: { text: answer(PLAN, 'SVG'), t } });

    const drawing = screen.getByRole('img', { name: 'Grundriss' });
    const image = drawing.querySelector('img');
    expect(image?.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(image?.getAttribute('draggable')).toBe('false');
    expect(drawing.querySelector('svg, script, rect')).toBeNull();
  });

  it('is called a drawing without a title, and its code is a click away', async () => {
    render(AnswerText, { props: { text: answer('<svg viewBox="0 0 400 300"/>'), t } });
    expect(screen.getByRole('img', { name: t('drawing.title') })).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: t('console.code.code') }));

    expect(document.querySelector('code')?.textContent).toContain('viewBox="0 0 400 300"');
  });

  it('stays code while it is being written, and in other languages', () => {
    const { unmount } = render(AnswerText, {
      props: { text: answer(PLAN), t, streaming: true },
    });
    expect(screen.queryByRole('img', { name: 'Grundriss' })).toBeNull();
    unmount();

    render(AnswerText, { props: { text: answer(PLAN, 'xml'), t } });
    expect(screen.queryByRole('img', { name: 'Grundriss' })).toBeNull();
  });

  it('says why it cannot be shown, without anything to copy or save', () => {
    render(AnswerText, { props: { text: answer('<svg width="100%"/>'), t } });

    const problem = screen.getByRole('alert').textContent;
    expect(problem).toContain(t('drawing.failed'));
    expect(problem).toContain(t('drawing.no_size'));
    expect(screen.queryByRole('button', { name: t('diagram.copy') })).toBeNull();
    expect(screen.queryByRole('button', { name: t('drawing.open') })).toBeNull();
  });

  it('is saved under its own name, on the ground that is chosen', async () => {
    const save = { svg: vi.fn(async () => true), picture: vi.fn(async () => true) };
    render(AnswerText, {
      props: { text: answer(PLAN), t },
      context: new Map([[DIAGRAM_SAVE, save]]),
    });
    const savePicture = () =>
      fireEvent.click(screen.getByRole('button', { name: t('diagram.save_picture') }));

    await fireEvent.click(screen.getByRole('button', { name: t('diagram.save') }));
    expect(save.svg).toHaveBeenCalledWith(
      PLAN.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'),
      `${t('drawing.file_name')}.svg`,
    );

    await savePicture();
    await waitFor(() =>
      expect(save.picture).toHaveBeenCalledWith(png.blob, `${t('drawing.file_name')}.png`),
    );
    await fireEvent.click(screen.getByRole('button', { name: t('drawing.paper') }));
    await savePicture();
    await waitFor(() =>
      expect(png.grounds).toEqual(['--color-surface-ink', '--color-surface-paper']),
    );
  });

  it('keeps its light ground in the large view', async () => {
    render(AnswerText, { props: { text: answer(PLAN), t } });
    await fireEvent.click(screen.getByRole('button', { name: t('drawing.paper') }));

    await fireEvent.click(screen.getByRole('button', { name: t('drawing.open') }));

    const large = within(await screen.findByRole('dialog', { name: t('drawing.title') }));
    const pressed = large.getByRole('button', { name: t('drawing.paper') });
    expect(pressed.getAttribute('aria-pressed')).toBe('true');
    expect(large.getByRole('img').querySelector('img')).not.toBeNull();
  });
});
