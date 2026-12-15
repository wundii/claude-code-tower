import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ToolPictures from './ToolPictures.svelte';
import { createExampleBridge, type ToolPicture } from './bridge';
import { createTranslate } from './i18n';
import { ToolPicturesState } from './toolPicturesState.svelte';

const PNG: ToolPicture = { kind: 'image', data: 'data:image/png,a', format: 'PNG' };

/** Shows the pictures below one line, one per given picture: `/0.png`, `/1.png` and so on. */
async function show(...shown: ToolPicture[]) {
  const shell = await createExampleBridge().loadAppShell();
  const t = createTranslate(shell.texts);
  const onOpen = vi.fn();
  const pictures = new ToolPicturesState(async (id) => shown[Number(id)] ?? null);
  const calls = shown.map((_, index) => ({ id: `${index}`, path: `/work/${index}.png` }));
  render(ToolPictures, { props: { calls, pictures, t, onOpen } });
  await Promise.all(calls.map((call) => pictures.load(call.id)));

  return { t, onOpen };
}

function sources(): (string | null)[] {
  return [...document.querySelectorAll('img')].map((image) => image.getAttribute('src'));
}

describe('ToolPictures', () => {
  it('shows a single picture and opens it in the viewer', async () => {
    const { t, onOpen } = await show(PNG);

    await fireEvent.click(screen.getByRole('button', { name: t('console.picture.open') }));

    expect(sources()).toEqual(['data:image/png,a']);
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('/work/0.png');
  });

  it('shows a changed picture before and after', async () => {
    const { t } = await show({
      kind: 'changed',
      before: 'data:image/svg+xml,old',
      after: 'data:image/svg+xml,new',
      format: 'SVG',
    });

    expect(await screen.findByText(t('console.picture.before'))).toBeTruthy();
    expect(screen.getByText(t('console.picture.after'))).toBeTruthy();
    expect(sources()).toEqual(['data:image/svg+xml,old', 'data:image/svg+xml,new']);
  });

  it('says that a picture is gone', async () => {
    const { t } = await show({ kind: 'missing' });

    expect(await screen.findByText(t('console.picture.missing'))).toBeTruthy();
  });

  it('says that a damaged picture cannot be shown', async () => {
    const { t } = await show(PNG);

    await vi.waitFor(() => expect(sources()).toHaveLength(1));
    await fireEvent.error(document.querySelector('img')!);

    expect(screen.getByText(t('console.picture.not_shown'))).toBeTruthy();
  });

  it('shows several pictures as a strip, each opens itself', async () => {
    const { t, onOpen } = await show(PNG, { kind: 'missing' });

    await fireEvent.click(
      screen.getByRole('button', { name: t('file.open', { path: '/work/0.png' }) }),
    );

    expect(screen.getByText('0.png')).toBeTruthy();
    expect(screen.getByText(t('console.picture.missing'))).toBeTruthy();
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('/work/0.png');
  });
});
