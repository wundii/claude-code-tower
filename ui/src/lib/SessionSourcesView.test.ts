import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import { setLinkOpener } from './links';
import { SessionSourcesState, type SourceNews } from './sessionSources.svelte';
import SessionSourcesView from './SessionSourcesView.svelte';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

async function show(sessionId = 'beispiel-1') {
  const bridge = createExampleBridge();
  const session = (await bridge.listSessions()).find((candidate) => candidate.id === sessionId)!;
  const news: SourceNews[] = [];
  const sources = new SessionSourcesState(bridge, (one) => news.push(one));
  await sources.open(session);
  const onOpenFile = vi.fn();
  const onShowCommand = vi.fn();
  const { container } = render(SessionSourcesView, {
    props: { sources, locale: 'de', t, onOpenFile, onShowCommand },
  });

  return { bridge, session, sources, news, onOpenFile, onShowCommand, container };
}

function names(container: HTMLElement): (string | null)[] {
  return [...container.querySelectorAll('.view-row .name')].map((name) => name.textContent);
}

async function pick(name: string) {
  await fireEvent.click(screen.getByText(name, { selector: '.view-row .name' }));
}

async function filterBy(text: string) {
  const filters = within(screen.getByRole('group', { name: t('sources.filter.label') }));
  await fireEvent.click(filters.getByRole('button', { name: new RegExp(`^${text}`) }));
}

describe('SessionSourcesView', () => {
  afterEach(() => setLinkOpener(() => {}));

  it('lists searches, pages, downloads and what was made of them', async () => {
    const { container } = await show();

    expect(screen.getAllByRole('heading', { level: 3 }).map((head) => head.textContent)).toEqual([
      `${t('sources.group.searches')} 1`,
      `${t('sources.group.pages')} 2`,
      `${t('sources.group.downloads')} 2`,
      `${t('sources.group.derived')} 3`,
    ]);
    expect(names(container)).toContain('seite-1.png … seite-3.png');
  });

  it('says so if the session took nothing from the web', async () => {
    await show('beispiel-2');

    expect(screen.getByText(t('sources.empty'))).toBeTruthy();
  });

  it('marks what failed, what is temporary and what is gone', async () => {
    await show();
    const row = (name: string) =>
      screen.getByText(name, { selector: '.view-row .name' }).closest('button')!.textContent;

    expect(row('Was das Wochenlimit bedeutet')).toContain(t('sources.mark.failed'));
    expect(row('preise-2026.pdf')).toContain(t('sources.mark.temporary'));
    expect(row('preise-2025.pdf')).toContain(t('sources.mark.gone'));
  });

  it('narrows the list to the temporary files that are still there', async () => {
    const { container } = await show();

    await filterBy(t('sources.filter.temporary'));

    expect(names(container)).toEqual([
      'preise-2026.pdf',
      'preise-2026.txt',
      'seite-1.png … seite-3.png',
    ]);
  });

  it('finds entries by name, address, program and the hits of a search', async () => {
    const { container } = await show();
    const find = (value: string) =>
      fireEvent.input(screen.getByRole('searchbox', { name: t('sources.search') }), {
        target: { value },
      });

    await find('TXT pdftotext');
    expect(names(container)).toEqual(['preise-2026.txt']);

    await find('blog.example.org');
    expect(names(container)).toEqual([
      'Wochenlimit Tarife Nutzung 2026',
      'Was das Wochenlimit bedeutet',
    ]);

    await find('gibt es nicht');
    expect(screen.getByText(t('sources.filter.none'))).toBeTruthy();
  });

  it('empties the search when a picked origin would be hidden by it', async () => {
    const { sources } = await show();
    sources.query = 'pdftotext';

    sources.pick(sources.fileEntry('/tmp/tarife/preise-2026.pdf')!);

    expect(sources.query).toBe('');
    expect(sources.selected?.id).toBe('file /tmp/tarife/preise-2026.pdf');
  });

  it('opens a hit in the browser and leads to the page if it was fetched', async () => {
    const opened = vi.fn();
    setLinkOpener(opened);
    const { sources } = await show();

    await fireEvent.click(screen.getByRole('button', { name: 'Preisliste 2026 (PDF)' }));
    await fireEvent.click(screen.getAllByRole('button', { name: t('sources.mark.fetched') })[0]!);

    expect(opened).toHaveBeenCalledWith('https://example.com/preise-2026.pdf');
    expect(sources.selected?.id).toBe('page https://docs.example.com/tarife/limits');
  });

  it('shows what a page answered and, unfolded, what Claude got', async () => {
    await show();
    await pick('Limits und Tarife im Überblick');

    expect(screen.getByText('HTTP 200 OK, HTML, 18.342 Zeichen')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: t('sources.received') }));

    expect(await screen.findByText(/Fenster von fünf Stunden/)).toBeTruthy();
  });

  it('follows a file to where it came from, also if the filter hides that', async () => {
    const { sources, container } = await show();
    sources.pick(sources.entries.find((entry) => entry.id.endsWith('docs/preise-2026.txt'))!);
    await waitFor(() => expect(container.querySelectorAll('ol.chain li')).toHaveLength(4));

    const chain = within(container.querySelector<HTMLElement>('ol.chain')!);
    await fireEvent.click(chain.getByRole('button', { name: 'preise-2026.pdf' }));

    expect(sources.selected?.id).toBe('file /tmp/tarife/preise-2026.pdf');
  });

  it('shows the start of a text file', async () => {
    await show();

    await filterBy(t('sources.filter.files'));

    expect(await screen.findByText(t('sources.preview'))).toBeTruthy();
  });

  it('looks at a file, opens its folder and saves a copy', async () => {
    const { bridge, news, onOpenFile } = await show();
    const folder = vi.spyOn(bridge, 'openSourceFolder').mockResolvedValue(false);
    await pick('preise-2026.pdf');

    await fireEvent.click(screen.getByRole('button', { name: t('files.view') }));
    await fireEvent.click(screen.getByRole('button', { name: t('sources.folder') }));
    await fireEvent.click(screen.getByRole('button', { name: t('sources.save') }));

    expect(onOpenFile).toHaveBeenCalledWith('/tmp/tarife/preise-2026.pdf');
    expect(folder).toHaveBeenCalledWith('beispiel-1', '/tmp/tarife/preise-2026.pdf');
    await waitFor(() => expect(news).toEqual(['folderFailed', 'saved']));
  });

  it('leads to the call that started the subagent', async () => {
    const { onShowCommand } = await show();

    await fireEvent.click(screen.getByRole('button', { name: t('views.show_command') }));

    expect(onShowCommand).toHaveBeenCalledWith('t-recherche');
  });

  it('keeps the picked entry when a turn ends and the list is read again', async () => {
    const { bridge, session, sources } = await show();
    await pick('preise-2026.pdf');
    const load = vi.spyOn(bridge, 'loadSessionSources');

    await sources.sessionChanged({ ...session, state: 'yourTurn' });
    await sources.refresh();

    expect(load).toHaveBeenCalled();
    expect(sources.selected?.id).toBe('file /tmp/tarife/preise-2026.pdf');
  });

  it('draws the list even if the core names one entry twice', async () => {
    const bridge = createExampleBridge();
    const session = (await bridge.listSessions()).find((one) => one.id === 'beispiel-1')!;
    const real = (await bridge.loadSessionSources(session.id))!;
    bridge.loadSessionSources = async () => ({
      ...real,
      searches: [...real.searches, ...real.searches],
    });
    const sources = new SessionSourcesState(bridge);
    await sources.open(session);

    const { container } = render(SessionSourcesView, {
      props: { sources, locale: 'de', t, onOpenFile: vi.fn(), onShowCommand: vi.fn() },
    });

    const searches = container.querySelectorAll('.view-row').length;
    expect(searches).toBe(sources.entries.length);
    expect(new Set(sources.entries.map((entry) => entry.id)).size).toBe(sources.entries.length);
  });
});
