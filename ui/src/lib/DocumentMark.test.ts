import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { TextDocument } from './bridge';
import { DOCUMENT_LINKS, type DocumentLinks } from './documentLinks';
import DocumentMark from './DocumentMark.svelte';

const PAGE: TextDocument = { name: 'docs/a.html', path: '/work/docs/a.html', kind: 'page' };
const PDF: TextDocument = { name: 'tmp/b.pdf', path: '/work/tmp/b.pdf', kind: 'pdf' };

function show(props: { name: string; code?: boolean; streaming?: boolean }, found: TextDocument[]) {
  const links = {
    find: vi.fn(async (name: string) => found.find((one) => one.name === name) ?? null),
    open: vi.fn(),
    label: (document: TextDocument) => (document.kind === 'page' ? 'Browser' : 'Betrachter'),
  } satisfies DocumentLinks;
  const shown = render(DocumentMark, { props, context: new Map([[DOCUMENT_LINKS, links]]) });

  return { ...shown, links };
}

describe('DocumentMark', () => {
  it('makes the name of a page that is there a button that opens it', async () => {
    const { links } = show({ name: 'docs/a.html', code: true }, [PAGE]);

    const button = await screen.findByRole('button', { name: 'docs/a.html: Browser' });
    await fireEvent.click(button);

    expect(button.title).toBe('Browser');
    expect(button.classList.contains('code')).toBe(true);
    expect(links.open).toHaveBeenCalledWith(PAGE);
  });

  it('says for a PDF that it opens in the viewer, also outside of code', async () => {
    show({ name: 'tmp/b.pdf' }, [PDF]);

    const button = await screen.findByRole('button', { name: 'tmp/b.pdf: Betrachter' });

    expect(button.classList.contains('code')).toBe(false);
  });

  it('makes the name of a Markdown file a button, too', async () => {
    const README: TextDocument = { name: 'README.md', path: '/work/README.md', kind: 'markdown' };
    const { links } = show({ name: 'README.md', code: true }, [README]);

    await fireEvent.click(await screen.findByRole('button', { name: 'README.md: Betrachter' }));

    expect(links.open).toHaveBeenCalledWith(README);
  });

  it('leaves a name without a file as it was', async () => {
    const { container, links } = show({ name: 'docs/fehlt.html', code: true }, []);

    await vi.waitFor(() => expect(links.find).toHaveBeenCalled());
    await Promise.resolve();

    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('code')?.textContent).toBe('docs/fehlt.html');
  });

  it('looks for nothing while the text is still being written', () => {
    const { container, links } = show({ name: 'docs/a.html', streaming: true }, [PAGE]);

    expect(links.find).not.toHaveBeenCalled();
    expect(container.textContent).toBe('docs/a.html');
  });

  it('shows the plain name where documents cannot be opened', () => {
    const { container } = render(DocumentMark, { props: { name: 'docs/a.html', code: true } });

    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('code')?.textContent).toBe('docs/a.html');
  });
});
