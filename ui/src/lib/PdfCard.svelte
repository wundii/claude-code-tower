<script lang="ts">
  // A PDF Claude read or wrote, below the line of its tool call (spec 0026, PU1 to PU7): its
  // first pages, what is known about it and the files that lie in it. The room for the pages
  // is there before they are, so the conversation does not jump.
  import { onDestroy } from 'svelte';
  import type { FileView, Locale } from './bridge';
  import { byteSize } from './byteSize';
  import type { Translate } from './i18n';
  import { whenInSight } from './inSight';
  import { fileAddress, openLink } from './links';
  import { openPdf, type PageSize, type PdfDocument } from './pdfDocument';
  import { paperOf } from './pdfLayout';
  import PdfPage from './PdfPage.svelte';

  let {
    path,
    loadFacts,
    loadData,
    locale,
    t,
    onOpen,
  }: {
    /** The whole path of the PDF. */
    path: string;
    loadFacts: (path: string) => Promise<FileView>;
    /** What the PDF holds, as base64. */
    loadData: (path: string) => Promise<string | null>;
    locale: Locale;
    t: Translate;
    /** Shows the PDF in the viewer, with one of its files picked if a chip was clicked. */
    onOpen: (path: string, file?: number) => void;
  } = $props();

  const PAGES_SHOWN = 2;
  const FILES_SHOWN = 3;
  const PAGE_HEIGHT = 136;

  let view = $state.raw<FileView | null>(null);
  let pdf = $state.raw<PdfDocument | null>(null);
  let sizes = $state.raw<PageSize[]>([]);
  let problem = $state<'missing' | 'damaged' | 'locked' | 'too_large' | null>(null);
  let gone = false;

  async function load() {
    try {
      const found = await loadFacts(path);
      if (found.kind === 'missing') {
        problem = 'missing';
        return;
      }
      view = found;
      if (found.kind === 'pdf' && found.tooLarge) {
        problem = 'too_large';
        return;
      }

      const data = await loadData(path);
      if (data === null) {
        problem = 'damaged';
        return;
      }
      const opened = await openPdf(data);
      const count = Math.min(opened.pageCount, PAGES_SHOWN);
      const first = await Promise.all(
        Array.from({ length: count }, (_, index) => opened.size(index + 1)),
      );
      if (gone) {
        opened.close();
        return;
      }
      sizes = first;
      pdf = opened;
    } catch (reason) {
      problem = reason === 'locked' ? 'locked' : 'damaged';
    }
  }

  onDestroy(() => {
    gone = true;
    pdf?.close();
  });

  const name = $derived(path.split('/').pop() ?? path);
  const files = $derived(view?.kind === 'pdf' ? view.files : []);
  const facts = $derived(
    [
      pdf?.pageCount === 1 ? t('pdf.one_page') : '',
      pdf && pdf.pageCount > 1 ? t('pdf.page_count', { count: `${pdf.pageCount}` }) : '',
      sizes[0] ? paperOf(sizes[0]) : '',
      view?.kind === 'pdf' ? byteSize(view.bytes, locale) : '',
      view?.kind === 'pdf' ? view.standard : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );
</script>

{#if problem === 'missing'}
  <p class="gone">{t('pdf.missing')}</p>
{:else if problem !== null}
  <p class="gone">
    {t('pdf.not_shown', { reason: t(`pdf.reason.${problem}`) })}
    <button class="open" type="button" onclick={() => openLink(fileAddress(path))}>
      {t('pdf.open_with')}
    </button>
  </p>
{:else}
  <div class="card" use:whenInSight={() => void load()}>
    <button
      class="pages"
      type="button"
      aria-label={t('file.open', { path })}
      onclick={() => onOpen(path)}
    >
      {#if pdf}
        {#each sizes as size, index (index)}
          <PdfPage
            {pdf}
            number={index + 1}
            width={(PAGE_HEIGHT * size.width) / size.height}
            height={PAGE_HEIGHT}
            plain
          />
        {/each}
        {#if pdf.pageCount > sizes.length}
          <span class="more">+{pdf.pageCount - sizes.length}</span>
        {/if}
      {/if}
    </button>
    <div class="about">
      <span class="name">{name}</span>
      <span class="facts">{facts}</span>
      {#if files.length > 0}
        <div class="files">
          {#each files.slice(0, FILES_SHOWN) as file, index (file.name)}
            <button class="file" type="button" onclick={() => onOpen(path, index)}>
              <svg aria-hidden="true" width="9" height="11" viewBox="0 0 9 11" fill="none">
                <path
                  d="M7.5 3.2v4.3a3 3 0 0 1-6 0V2.8a2 2 0 0 1 4 0v4.5a1 1 0 0 1-2 0V3.2"
                  stroke="currentColor"
                />
              </svg>
              {file.name}
            </button>
          {/each}
          {#if files.length > FILES_SHOWN}
            <span class="facts">
              {t('pdf.more_files', { count: `${files.length - FILES_SHOWN}` })}
            </span>
          {/if}
        </div>
      {/if}
      <button class="open" type="button" onclick={() => onOpen(path)}>
        {t('console.picture.open')}
      </button>
    </div>
  </div>
{/if}

<style>
  button {
    padding: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .card {
    display: flex;
    gap: var(--space-16);
    width: fit-content;
    max-width: 100%;
    padding: var(--space-10);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .card:hover {
    border-color: var(--color-brand-secondary);
  }

  .pages {
    display: flex;
    flex: none;
    gap: var(--space-6);
    min-width: 96px;
    height: 136px;
  }

  .pages :global(.page) {
    border-radius: var(--radius-sm);
  }

  .more {
    display: grid;
    place-items: center;
    width: 40px;
    height: 100%;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    border: 1px dashed var(--color-surface-line-strong);
    border-radius: var(--radius-sm);
  }

  .about {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    align-items: flex-start;
    min-width: 180px;
  }

  .name {
    max-width: 100%;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .facts {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .files {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-6);
    align-items: center;
    margin-top: var(--space-4);
  }

  .file {
    display: inline-flex;
    gap: var(--space-6);
    align-items: center;
    padding: 1px var(--space-8);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
  }

  .file:hover {
    border-color: var(--color-brand-secondary);
  }

  .file svg {
    color: var(--color-signal-your-turn);
  }

  .open {
    margin-top: auto;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-decoration: underline dotted;
  }

  .open:hover {
    color: var(--color-text-strong);
  }

  .gone {
    width: fit-content;
    margin: 0;
    padding: var(--space-8) var(--space-12);
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
    border: 1px dashed var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }
</style>
