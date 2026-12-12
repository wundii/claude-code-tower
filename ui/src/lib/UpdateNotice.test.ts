import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge, EXAMPLE_UPDATE } from './bridge';
import { createTranslate } from './i18n';
import { setLinkOpener } from './links';
import UpdateNotice from './UpdateNotice.svelte';

async function shown(found = EXAMPLE_UPDATE) {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
  render(UpdateNotice, { props: { found, own: '0.5.0', t } });
  const mark = screen.getByRole('button', {
    name: t('footer.update_available', { version: found.version }),
  });

  return { t, mark };
}

describe('UpdateNotice', () => {
  afterEach(() => {
    setLinkOpener(() => {});
    vi.unstubAllGlobals();
  });

  it('shows only the mark until it is clicked', async () => {
    const { mark } = await shown();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mark.getAttribute('aria-expanded')).toBe('false');
  });

  it('tells what the release changes and how it is installed', async () => {
    const { t, mark } = await shown();

    await fireEvent.click(mark);

    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe(
      t('footer.update_title', { version: '0.6.0' }),
    );
    expect(screen.getByText(t('footer.update_own', { version: '0.5.0' }))).toBeTruthy();
    expect(screen.getByText(EXAMPLE_UPDATE.notes.map((note) => note.text)[0] ?? '')).toBeTruthy();
    expect(screen.getAllByText(t('footer.update_note.feat'))).toHaveLength(2);
    expect(screen.getByText(t('footer.update_note.fix'))).toBeTruthy();
    expect(screen.getByText('sudo apt install ./Tower_0.6.0_amd64.deb')).toBeTruthy();
    expect(screen.queryByText(t('footer.update_more'))).toBeNull();
  });

  it('copies the command', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { t, mark } = await shown();

    await fireEvent.click(mark);
    await fireEvent.click(screen.getByRole('button', { name: t('console.code.copy') }));

    expect(writeText).toHaveBeenCalledWith('sudo apt install ./Tower_0.6.0_amd64.deb');
    expect(await screen.findByRole('button', { name: t('console.code.copied') })).toBeTruthy();
  });

  it('opens the package and the page of the release', async () => {
    const opened: string[] = [];
    setLinkOpener((address) => opened.push(address));
    const { t, mark } = await shown();

    await fireEvent.click(mark);
    await fireEvent.click(screen.getByRole('button', { name: t('footer.update_download') }));
    await fireEvent.click(screen.getByRole('button', { name: t('footer.update_open') }));

    expect(opened).toEqual([
      'https://github.com/wundii/claude-code-tower/releases/download/v0.6.0/Tower_0.6.0_amd64.deb',
      EXAMPLE_UPDATE.url,
    ]);
  });

  it('offers only the page of the release on a system without a known way', async () => {
    const { t, mark } = await shown({
      ...EXAMPLE_UPDATE,
      install: null,
      notes: [],
      moreNotes: true,
    });

    await fireEvent.click(mark);

    expect(screen.queryByText(t('footer.update_install_title'))).toBeNull();
    expect(screen.queryByText(t('footer.update_news'))).toBeNull();
    expect(screen.queryByRole('button', { name: t('footer.update_download') })).toBeNull();
    expect(screen.getByRole('button', { name: t('footer.update_open') })).toBeTruthy();
  });

  it('says that the release has more changes than it tells', async () => {
    const { t, mark } = await shown({ ...EXAMPLE_UPDATE, moreNotes: true });

    await fireEvent.click(mark);

    expect(screen.getByText(t('footer.update_more'))).toBeTruthy();
  });

  it('closes on Escape', async () => {
    const { mark } = await shown();

    await fireEvent.click(mark);
    await fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(mark.getAttribute('aria-expanded')).toBe('false');
  });
});
