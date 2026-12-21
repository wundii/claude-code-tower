import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import { FileViewState } from './fileView.svelte';
import FileViewer from './FileViewer.svelte';
import { createTranslate } from './i18n';

const bridge = createExampleBridge();
const shell = await bridge.loadAppShell();
const t = createTranslate(shell.texts);

const ASSETS = '/home/beispiel/Projekte/claude-code-tower/assets';

async function show(name = 'skizze.svg') {
  const file = new FileViewState(bridge);
  await file.open(`${ASSETS}/${name}`, null);
  render(FileViewer, { props: { file, locale: shell.locale, t } });

  return file;
}

function shownPicture(): HTMLImageElement {
  return document.querySelector<HTMLImageElement>('.stage img')!;
}

function strip() {
  return within(screen.getByRole('list', { name: t('file.image.strip') }));
}

describe('a picture in the viewer', () => {
  it('shows the picture with its name, size and kind', async () => {
    await show();

    expect(screen.getByRole('heading', { name: 'skizze.svg' })).toBeTruthy();
    expect(shownPicture().src).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(document.querySelector('.info')?.textContent).toMatch(/345\sByte · SVG$/);
  });

  it('tells the measures once the picture is drawn', async () => {
    await show();
    const picture = shownPicture();
    Object.defineProperty(picture, 'naturalWidth', { value: 360 });
    Object.defineProperty(picture, 'naturalHeight', { value: 480 });

    await fireEvent.load(picture);

    expect(document.querySelector('.info')?.textContent).toMatch(/^360 × 480 px · /);
  });

  it('starts fitted, shows the picture pixel by pixel, and fits it again', async () => {
    await show();
    const fit = screen.getByRole('button', { name: t('file.image.fit') });
    const actual = screen.getByRole('button', { name: t('file.image.actual') });

    expect(fit.getAttribute('aria-pressed')).toBe('true');

    await fireEvent.click(actual);

    expect(actual.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.percent')?.textContent).toMatch(/^100\s?%$/);

    await fireEvent.click(fit);

    expect(fit.getAttribute('aria-pressed')).toBe('true');
  });

  it('zooms with the wheel', async () => {
    await show();
    await fireEvent.click(screen.getByRole('button', { name: t('file.image.actual') }));

    await fireEvent.wheel(document.querySelector('.stage')!, { deltaY: -100 });

    expect(document.querySelector('.percent')?.textContent).toMatch(/^115\s?%$/);
  });

  it('lists the pictures of the folder and marks the shown one', async () => {
    await show();

    const thumbs = strip().getAllByRole('button');

    expect(thumbs.map((thumb) => thumb.getAttribute('title'))).toEqual([
      'ablauf.svg',
      'skizze.svg',
      'zeichen.svg',
    ]);
    expect(thumbs[1]?.getAttribute('aria-current')).toBe('true');
  });

  it('shows another picture of the folder on a click and with the arrow keys', async () => {
    const file = await show();

    await fireEvent.click(strip().getByRole('button', { name: /zeichen\.svg/ }));
    await waitFor(() => expect(file.path).toBe(`${ASSETS}/zeichen.svg`));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'zeichen.svg' })).toBeTruthy());

    await fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'skizze.svg' })).toBeTruthy());

    await fireEvent.keyDown(window, { key: 'ArrowRight' });
    await fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'zeichen.svg' })).toBeTruthy());
  });

  it('has no choice between group and folder when opened on its own', async () => {
    await show();

    expect(screen.queryByRole('button', { name: new RegExp(t('views.conversation')) })).toBeNull();
  });
});

describe('a picture opened from a group of the conversation', () => {
  const GROUP = [`${ASSETS}/ablauf.svg`, `${ASSETS}/zeichen.svg`];

  async function showGrouped() {
    const file = new FileViewState(bridge);
    await file.open(`${ASSETS}/zeichen.svg`, null, null, { group: GROUP });
    render(FileViewer, { props: { file, locale: shell.locale, t } });

    return file;
  }

  const choice = (text: string) => screen.getByRole('button', { name: new RegExp(text) });

  it('shows the group first and leafs through it with the arrow keys', async () => {
    const file = await showGrouped();

    expect(choice(t('views.conversation')).getAttribute('aria-pressed')).toBe('true');
    expect(choice(t('views.conversation')).textContent).toContain('2');
    expect(
      strip()
        .getAllByRole('button')
        .map((thumb) => thumb.getAttribute('title')),
    ).toEqual(['ablauf.svg', 'zeichen.svg']);

    // The picture between them in the folder is passed over.
    await fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => expect(file.path).toBe(`${ASSETS}/ablauf.svg`));
    expect(file.group).toEqual(GROUP);
  });

  it('shows the folder on demand and comes back to the group', async () => {
    const file = await showGrouped();

    await fireEvent.click(choice(t('file.image.strip')));
    expect(choice(t('file.image.strip')).getAttribute('aria-pressed')).toBe('true');
    expect(strip().getAllByRole('button')).toHaveLength(3);

    await fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => expect(file.path).toBe(`${ASSETS}/skizze.svg`));

    // From a picture outside of the group, the group starts at its first one.
    await fireEvent.click(choice(t('views.conversation')));
    await waitFor(() => expect(file.path).toBe(`${ASSETS}/ablauf.svg`));
    expect(strip().getAllByRole('button')).toHaveLength(2);
  });
});
