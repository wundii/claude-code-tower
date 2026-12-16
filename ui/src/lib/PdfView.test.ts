import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge } from './bridge';
import { EXAMPLE_PDF } from './bridge/example';
import { FileViewState, type PdfNews } from './fileView.svelte';
import FileViewer from './FileViewer.svelte';
import { createTranslate } from './i18n';
import { setLinkOpener } from './links';
import PdfCard from './PdfCard.svelte';
import { openPdf, type PdfDocument } from './pdfDocument';

// The test DOM cannot draw; the screenshot tests see the real pages.
vi.mock('./pdfDocument', () => ({ openPdf: vi.fn() }));

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);
const close = vi.fn();

const drawn = () => ({ done: Promise.resolve(), cancel: () => {} });
const threePages: PdfDocument = {
  pageCount: 3,
  size: async () => ({ width: 595, height: 842 }),
  draw: drawn,
  writeText: drawn,
  links: async (page) =>
    page === 1
      ? [
          { left: 0, top: 0, width: 0.1, height: 0.1, address: 'https://example.org/', page: null },
          { left: 0, top: 0.5, width: 0.1, height: 0.1, address: null, page: 3 },
        ]
      : [],
  close,
};

beforeEach(() => {
  // Without it every page counts as in sight.
  vi.stubGlobal('IntersectionObserver', undefined);
  close.mockClear();
  vi.mocked(openPdf).mockReset().mockResolvedValue(threePages);
});

async function show(changes: Partial<Bridge> = {}) {
  const news: PdfNews[] = [];
  const file = new FileViewState({ ...createExampleBridge(), ...changes }, (said) =>
    news.push(said),
  );
  await file.open(EXAMPLE_PDF, '/home/beispiel');
  const view = render(FileViewer, { props: { file, locale: shell.locale, t } });

  return { file, news, ...view };
}

const place = (number: number) => t('pdf.place', { number: `${number}`, count: '3' });
const listed = (name: string) => within(screen.getByText(name).closest('li') as HTMLElement);

describe('PdfView', () => {
  it('shows every page small and large, and what is known about the PDF', async () => {
    const { unmount } = await show();

    expect(await screen.findByText(place(1))).toBeTruthy();
    const pages = within(screen.getByRole('navigation', { name: t('pdf.pages') }));
    expect(pages.getAllByRole('button')).toHaveLength(3);
    expect(screen.getByText(/3 Seiten.*PDF\/A-3B/)).toBeTruthy();

    unmount();
    expect(close).toHaveBeenCalledOnce();
  });

  it('goes to a page by key, by its small picture, by the arrows and by a link', async () => {
    const { file } = await show();
    await screen.findByText(place(1));

    await fireEvent.keyDown(window, { key: 'PageDown' });
    expect(file.page).toBe(2);
    await fireEvent.keyDown(window, { key: 'End' });
    expect(file.page).toBe(3);
    await fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(file.page).toBe(3);
    await fireEvent.click(screen.getByLabelText(t('pdf.go_to_page', { number: '1' })));
    expect(file.page).toBe(1);
    await fireEvent.click(screen.getByLabelText(t('pdf.next')));
    expect(screen.getByText(place(2))).toBeTruthy();
    await fireEvent.click(await screen.findByRole('link', { name: '3' }));
    expect(file.page).toBe(3);
  });

  it('opens a link to the web in the browser', async () => {
    const opened: string[] = [];
    setLinkOpener((address) => void opened.push(address));
    await show();

    await fireEvent.click(await screen.findByRole('link', { name: 'https://example.org/' }));

    expect(opened).toEqual(['https://example.org/']);
  });

  it.each([
    ['locked', 'pdf.reason.locked'],
    ['damaged', 'pdf.reason.damaged'],
  ] as const)('says that a PDF is %s', async (problem, reason) => {
    vi.mocked(openPdf).mockRejectedValue(problem);
    await show();

    expect(await screen.findByText(t('pdf.not_shown', { reason: t(reason) }))).toBeTruthy();
    expect(screen.getByText(t('pdf.open_with'))).toBeTruthy();
  });

  it('shows a file of the PDF and leads back to the page and the file', async () => {
    const { file } = await show();
    await screen.findByText(place(1));
    await fireEvent.keyDown(window, { key: 'PageDown' });

    await fireEvent.click(listed('factur-x.xml').getByLabelText(t('pdf.file_view')));

    expect(await screen.findByRole('heading', { name: 'factur-x.xml' })).toBeTruthy();
    expect(screen.getByText(t('pdf.from', { name: 'rechnung-2026-0815.pdf' }))).toBeTruthy();

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(await screen.findByText(place(2))).toBeTruthy();
    expect(file.picked).toBe(0);
    expect(file.path).toBe(EXAMPLE_PDF);
    expect(file.projectPath).toBe('/home/beispiel');

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(file.path).toBeNull();
  });

  it('offers to open no program', async () => {
    await show();

    expect(listed('pruefen.sh').queryByLabelText(t('pdf.file_open'))).toBeNull();
    expect(listed('pruefen.sh').getByLabelText(t('pdf.file_save'))).toBeTruthy();
    expect(listed('factur-x.xml').getByLabelText(t('pdf.file_open'))).toBeTruthy();
  });

  it('says what was saved and what did not work', async () => {
    const { news } = await show();

    await fireEvent.click(listed('factur-x.xml').getByLabelText(t('pdf.file_save')));
    await waitFor(() => expect(news).toEqual([{ saved: true }]));
    await fireEvent.click(listed('factur-x.xml').getByLabelText(t('pdf.file_open')));
    await waitFor(() =>
      expect(news.at(-1)).toEqual({ saved: false, error: { kind: 'notOpened' } }),
    );
  });

  it('asks before it replaces files when it saves all', async () => {
    const asked: string[] = [];
    const { news } = await show({
      savePdfFiles: async (_path, _folder, existing) => {
        asked.push(existing);
        return existing === 'ask' ? ['factur-x.xml'] : [];
      },
    });

    await fireEvent.click(screen.getByText(t('pdf.save_all')));
    expect(await screen.findByText(t('pdf.taken', { names: 'factur-x.xml' }))).toBeTruthy();
    expect(news).toEqual([]);

    await fireEvent.click(screen.getByText(t('pdf.skip')));
    await waitFor(() => expect(news).toEqual([{ saved: true }]));
    expect(asked).toEqual(['ask', 'skip']);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('PdfCard', () => {
  function card(path = EXAMPLE_PDF) {
    const bridge = createExampleBridge();
    const opened: [string, number | undefined][] = [];
    render(PdfCard, {
      props: {
        path,
        loadFacts: (asked) => bridge.loadFile(asked, null),
        loadData: (asked) => bridge.loadPdf(asked),
        locale: shell.locale,
        t,
        onOpen: (asked, file) => opened.push([asked, file]),
      },
    });

    return opened;
  }

  it('shows two pages, the facts and the files of the PDF', async () => {
    const opened = card();

    expect(await screen.findByText(/3 Seiten · A4 · .* · PDF\/A-3B/)).toBeTruthy();
    expect(screen.getByText('+1')).toBeTruthy();
    await fireEvent.click(screen.getByText('pruefen.sh'));
    await fireEvent.click(screen.getByText(t('console.picture.open')));

    expect(opened).toEqual([
      [EXAMPLE_PDF, 1],
      [EXAMPLE_PDF, undefined],
    ]);
  });

  it('says that the PDF is gone or cannot be shown', async () => {
    card('/work/fehlt.pdf');
    expect(await screen.findByText(t('pdf.missing'))).toBeTruthy();

    vi.mocked(openPdf).mockRejectedValue('locked');
    card();
    expect(await screen.findByText(new RegExp(t('pdf.reason.locked')))).toBeTruthy();
  });
});
