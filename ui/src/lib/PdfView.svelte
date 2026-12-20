<script lang="ts">
  // A PDF to look at (spec 0026, PB1 to PB6): all pages small on the left, large one below the
  // other in the middle, and on the right the files that lie in it.
  import { onDestroy, untrack } from 'svelte';
  import type { FileView, Locale } from './bridge';
  import { byteSize } from './byteSize';
  import type { FileViewState } from './fileView.svelte';
  import type { Translate } from './i18n';
  import { openPdf, type PageSize, type PdfDocument, type PdfProblem } from './pdfDocument';
  import PdfFiles from './PdfFiles.svelte';
  import { PAGE_GAP, pageAt, scaleFor, stepped, topsOf, type Zoom } from './pdfLayout';
  import PdfPage from './PdfPage.svelte';

  let {
    pdf: shown,
    file,
    locale,
    t,
  }: {
    pdf: Extract<FileView, { kind: 'pdf' }>;
    file: FileViewState;
    locale: Locale;
    t: Translate;
  } = $props();

  const SMALL_WIDTH = 84;

  let pdf = $state.raw<PdfDocument | null>(null);
  let sizes = $state.raw<PageSize[]>([]);
  let problem = $state<PdfProblem | 'tooLarge' | 'missing' | null>(null);
  let gone = false;

  let zoom = $state<Zoom>('width');
  let stage = $state<HTMLDivElement>();
  let strip = $state<HTMLElement>();
  let roomWidth = $state(0);
  let roomHeight = $state(0);

  const scale = $derived(scaleFor(zoom, sizes, { width: roomWidth, height: roomHeight }));
  const tops = $derived(topsOf(sizes, scale));

  /** Where the reader is: how many page heights below the top of the shown page. */
  let within = 0;
  /** The page that was asked for. At the end of the document it may not reach the top. */
  let aimed: number | null = null;

  async function load() {
    if (shown.tooLarge) {
      problem = 'tooLarge';
      return;
    }

    const data = await file.loadPdf(shown.path).catch(() => null);
    if (data === null) {
      problem = 'missing';
      return;
    }
    try {
      const opened = await openPdf(data);
      const all = Array.from({ length: opened.pageCount }, (_, index) => opened.size(index + 1));
      const found = await Promise.all(all);
      // The viewer may be closed by now.
      if (gone) {
        opened.close();
        return;
      }
      sizes = found;
      pdf = opened;
    } catch (reason) {
      problem = reason === 'locked' ? 'locked' : 'damaged';
    }
  }
  void load();

  onDestroy(() => {
    gone = true;
    pdf?.close();
  });

  // Another zoom or another width of the window keeps the place. This also brings up the page
  // the viewer begins with.
  $effect(() => {
    const page = untrack(() => file.page);
    const top = tops[page - 1];
    if (!stage || top === undefined) return;

    const height = untrack(() => sizes[page - 1]!.height) * scale;
    aimed = page;
    stage.scrollTop = top - PAGE_GAP / 2 + within * height;
  });

  // Keeps the small picture of the shown page in sight.
  $effect(() => {
    const small = strip?.children[file.page - 1] as HTMLElement | undefined;
    if (!strip || !small) return;

    const above = small.offsetTop - strip.offsetTop;
    if (above < strip.scrollTop) strip.scrollTop = above - PAGE_GAP;
    const below = above + small.offsetHeight - strip.clientHeight;
    if (below > strip.scrollTop) strip.scrollTop = below + PAGE_GAP;
  });

  function onScroll() {
    if (!stage || tops.length === 0) return;

    const page = aimed ?? pageAt(tops, stage.scrollTop, stage.clientHeight);
    file.page = page;
    within = (stage.scrollTop + PAGE_GAP / 2 - tops[page - 1]!) / (sizes[page - 1]!.height * scale);
  }

  function goTo(page: number) {
    if (!stage || page < 1 || page > tops.length) return;

    within = 0;
    aimed = page;
    file.page = page;
    stage.scrollTop = tops[page - 1]! - PAGE_GAP / 2;
  }

  function onWheel(event: WheelEvent) {
    aimed = null;
    if (!event.ctrlKey) return;

    event.preventDefault();
    zoom = stepped(scale, event.deltaY < 0);
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) {
      return;
    }

    const target = {
      PageUp: file.page - 1,
      ArrowLeft: file.page - 1,
      PageDown: file.page + 1,
      ArrowRight: file.page + 1,
      Home: 1,
      End: tops.length,
    }[event.key];
    if (target === undefined) return;

    event.preventDefault();
    goTo(target);
  }

  const facts = $derived(
    [
      sizes.length === 1 ? t('pdf.one_page') : '',
      sizes.length > 1 ? t('pdf.page_count', { count: `${sizes.length}` }) : '',
      shown.bytes > 0 ? byteSize(shown.bytes, locale) : '',
      shown.standard,
    ]
      .filter(Boolean)
      .join(' · '),
  );

  const reason = $derived(
    problem === 'locked'
      ? t('pdf.reason.locked')
      : problem === 'tooLarge'
        ? t('pdf.reason.too_large')
        : t('pdf.reason.damaged'),
  );
</script>

<svelte:window onkeydown={onKeydown} />

<div class="pdf">
  <div class="bar">
    <span class="facts">{facts}</span>
    {#if pdf}
      <div class="zoom" role="group" aria-label={t('pdf.zoom')}>
        <button
          type="button"
          aria-label={t('pdf.smaller')}
          title={t('pdf.smaller')}
          onclick={() => (zoom = stepped(scale, false))}
        >
          −
        </button>
        <button type="button" aria-pressed={zoom === 'width'} onclick={() => (zoom = 'width')}>
          {t('pdf.fit_width')}
        </button>
        <button type="button" aria-pressed={zoom === 'page'} onclick={() => (zoom = 'page')}>
          {t('pdf.fit_page')}
        </button>
        <button
          type="button"
          aria-label={t('pdf.larger')}
          title={t('pdf.larger')}
          onclick={() => (zoom = stepped(scale, true))}
        >
          +
        </button>
      </div>
    {/if}
    {#if problem !== 'missing'}
      <button class="action" type="button" onclick={() => void file.openPdfOutside(shown.path)}>
        {t('pdf.open_with')}
      </button>
      <button class="action" type="button" onclick={() => void file.savePdf(shown.path)}>
        {t('pdf.save')}
      </button>
    {/if}
  </div>

  <div class="parts">
    {#if problem !== null}
      <p class="note" role="status">
        {problem === 'missing' ? t('pdf.missing') : t('pdf.not_shown', { reason })}
      </p>
    {:else if !pdf}
      <p class="note" role="status">{t('pdf.loading')}</p>
    {:else}
      <nav bind:this={strip} aria-label={t('pdf.pages')}>
        {#each sizes as size, index (index)}
          <button
            type="button"
            aria-label={t('pdf.go_to_page', { number: `${index + 1}` })}
            aria-current={file.page === index + 1 ? 'page' : undefined}
            onclick={() => goTo(index + 1)}
          >
            <PdfPage
              {pdf}
              number={index + 1}
              width={SMALL_WIDTH}
              height={(SMALL_WIDTH * size.height) / size.width}
              scroller={strip}
              plain
            />
            <span aria-hidden="true">{index + 1}</span>
          </button>
        {/each}
      </nav>
      <div class="middle">
        <div
          class="stage"
          role="document"
          bind:this={stage}
          bind:clientWidth={roomWidth}
          bind:clientHeight={roomHeight}
          onscroll={onScroll}
          onwheel={onWheel}
          onpointerdown={() => (aimed = null)}
        >
          <div class="pages" style:gap="{PAGE_GAP}px" style:padding="{PAGE_GAP}px">
            {#each sizes as size, index (index)}
              <PdfPage
                {pdf}
                number={index + 1}
                width={size.width * scale}
                height={size.height * scale}
                scroller={stage}
                onPage={goTo}
              />
            {/each}
          </div>
        </div>
        <div class="place">
          <button
            type="button"
            aria-label={t('pdf.previous')}
            disabled={file.page <= 1}
            onclick={() => goTo(file.page - 1)}
          >
            ‹
          </button>
          <span>{t('pdf.place', { number: `${file.page}`, count: `${sizes.length}` })}</span>
          <button
            type="button"
            aria-label={t('pdf.next')}
            disabled={file.page >= sizes.length}
            onclick={() => goTo(file.page + 1)}
          >
            ›
          </button>
        </div>
      </div>
    {/if}
    {#if shown.files.length > 0}
      <PdfFiles pdf={shown} {file} {locale} {t} />
    {/if}
  </div>
</div>

<style>
  .pdf {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .bar {
    display: flex;
    flex: none;
    gap: var(--space-10);
    align-items: center;
    min-height: 42px;
    padding: 0 var(--space-16);
    border-bottom: 1px solid var(--color-editor-line);
  }

  .facts {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-editor-text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .zoom {
    display: flex;
    flex: none;
    overflow: hidden;
    border: 1px solid var(--color-editor-line-number);
    border-radius: var(--radius-md);
  }

  .zoom button,
  .action {
    height: 26px;
    padding: 0 var(--space-12);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-editor-text);
    white-space: nowrap;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .zoom button + button {
    border-left: 1px solid var(--color-editor-line-number);
  }

  .zoom button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  .action {
    border: 1px solid var(--color-editor-line-number);
    border-radius: var(--radius-md);
  }

  .zoom button:hover,
  .action:hover {
    color: var(--color-text-strong);
  }

  .action:hover {
    border-color: var(--color-editor-function);
  }

  .parts {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .note {
    flex: 1;
    margin: var(--space-16);
    color: var(--color-editor-text);
  }

  nav {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: var(--space-12);
    align-items: center;
    width: 124px;
    padding: var(--space-16) 0;
    overflow-y: auto;
    background: var(--color-editor-gutter);
    border-right: 1px solid var(--color-editor-line);
  }

  nav button {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: var(--space-6);
    align-items: center;
    padding: 0;
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    background: none;
    border: 0;
    cursor: pointer;
  }

  nav button :global(.page) {
    outline: 2px solid transparent;
    outline-offset: 2px;
  }

  nav button:hover :global(.page) {
    outline-color: var(--color-editor-line-number);
  }

  nav button[aria-current='page'] {
    color: var(--color-text-strong);
  }

  nav button[aria-current='page'] :global(.page) {
    outline-color: var(--color-brand-primary);
  }

  .middle {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  .stage {
    position: absolute;
    inset: 0;
    overflow: auto;
    /* The bar must not come and go: it would change the width the pages are fitted to. */
    overflow-y: scroll;
  }

  .pages {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: max-content;
    min-width: 100%;
  }

  .place {
    position: absolute;
    bottom: 14px;
    left: 50%;
    display: flex;
    gap: var(--space-8);
    align-items: center;
    padding: var(--space-4) var(--space-8);
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    white-space: nowrap;
    background: var(--color-editor-gutter);
    border: 1px solid var(--color-editor-line-number);
    border-radius: var(--radius-full);
    transform: translateX(-50%);
  }

  .place button {
    width: 24px;
    height: 24px;
    padding: 0;
    font-size: var(--font-size-xl);
    line-height: 1;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .place button:disabled {
    cursor: default;
    opacity: var(--opacity-disabled);
  }
</style>
