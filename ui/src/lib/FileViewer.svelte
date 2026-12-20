<script lang="ts">
  // A file to look at, in place of the console: its text with line numbers, coloured like in
  // an editor, or the picture it is. A Markdown file is shown as the document it describes; its
  // source is one click away. Tower only shows files; it never changes them.
  import type { Locale } from './bridge';
  import FileContent from './FileContent.svelte';
  import { FileSearchState } from './fileSearch.svelte';
  import type { FileViewState } from './fileView.svelte';
  import type { Translate } from './i18n';

  let { file, locale, t }: { file: FileViewState; locale: Locale; t: Translate } = $props();

  const view = $derived(file.view);
  // While the text is on its way, the path that was asked for stands in.
  const path = $derived(
    view?.kind === 'text' || view?.kind === 'image' || view?.kind === 'pdf'
      ? view.path
      : (file.path ?? ''),
  );
  const name = $derived(path.split('/').pop() ?? path);
  /** The PDF the file lies in. Where it was unpacked to is nothing the user needs to know. */
  const origin = $derived(file.origin);
  const folder = $derived(origin ? '' : path.slice(0, path.length - name.length));

  const isMarkdown = $derived(view?.kind === 'text' && view.language === 'markdown');

  /** Strg+F searches in the file. */
  const search = new FileSearchState();

  /** What is selected in one line, to search for it. */
  function selectedText(): string {
    const selected = window.getSelection()?.toString() ?? '';
    return selected.includes('\n') ? '' : selected;
  }

  let backButton = $state<HTMLButtonElement>();

  // Without `preventScroll` the browser would scroll the place the viewer slides into to
  // bring the button into sight, while the viewer still lies beside it: the viewer would
  // jump ahead and then slide on from there.
  $effect(() => backButton?.focus({ preventScroll: true }));
</script>

<!-- In the capture phase, so that Escape closes only this view and not what lies under it. -->
<svelte:window
  onkeydowncapture={(event) => {
    // Alt and the arrows go back and forth between the places of Strg+Klick (spec 0035, S4).
    if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      event.stopPropagation();
      void (event.key === 'ArrowLeft' ? file.goBack() : file.goForward());
      return;
    }
    const onlyControl = event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
    if (onlyControl && event.key.toLowerCase() === 'f' && view?.kind === 'text') {
      event.preventDefault();
      event.stopPropagation();
      search.show(selectedText());
      return;
    }
    if (event.key !== 'Escape') return;
    // A dialog over the viewer, like a diagram shown large, closes first.
    if (document.querySelector('[aria-modal="true"]') !== null) return;

    event.stopPropagation();
    if (search.shown) search.close();
    else file.back();
  }}
/>

<section class="viewer" aria-label={t('file.open', { path })}>
  <header>
    <button type="button" class="back" bind:this={backButton} onclick={() => file.back()}>
      <svg aria-hidden="true" width="7" height="12" viewBox="0 0 7 12" fill="none">
        <path d="M6 1L1 6l5 5" stroke="currentColor" stroke-width="1.6" />
      </svg>
      {t('console.tool.back')}
    </button>
    {#if file.backs.length > 0 || file.forwards.length > 0}
      <div class="places" role="group" aria-label={t('code.jump.places')}>
        <button
          type="button"
          title={t('code.jump.back')}
          aria-label={t('code.jump.back')}
          disabled={file.backs.length === 0}
          onclick={() => void file.goBack()}
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M12 7H2M6 3L2 7l4 4" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </button>
        <button
          type="button"
          title={t('code.jump.forward')}
          aria-label={t('code.jump.forward')}
          disabled={file.forwards.length === 0}
          onclick={() => void file.goForward()}
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M2 7h10M8 3l4 4-4 4" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </button>
      </div>
    {/if}
    <h2>{name}</h2>
    {#if origin}
      <span class="from">{t('pdf.from', { name: origin.path.split('/').pop() ?? '' })}</span>
    {:else}
      <span class="folder">{folder}</span>
    {/if}
    {#if isMarkdown}
      <div class="views" role="group" aria-label={t('file.view_label')}>
        <button type="button" aria-pressed={!file.asSource} onclick={() => (file.asSource = false)}>
          {t('file.preview')}
        </button>
        <button type="button" aria-pressed={file.asSource} onclick={() => (file.asSource = true)}>
          {t('file.source')}
        </button>
      </div>
    {/if}
    {#if origin}
      <div class="actions">
        <button
          type="button"
          onclick={() => void file.savePdfFile(origin.path, origin.index, origin.name)}
        >
          {t('pdf.save')}
        </button>
        {#if !origin.program}
          <button
            type="button"
            onclick={() => void file.openPdfFile(origin.path, origin.index, origin.name)}
          >
            {t('pdf.file_open')}
          </button>
        {/if}
      </div>
    {/if}
  </header>

  <FileContent
    {file}
    {locale}
    {t}
    {search}
    onShow={(shown) => void file.open(shown, file.projectPath)}
  />
</section>

<style>
  /* The bar has the editor's colours; what lies below it gets them from the file's view,
     which leaves Markdown read as a document in Tower's colours. */
  .viewer {
    position: absolute;
    inset: 0;
    z-index: var(--layer-panel);
    display: flex;
    flex-direction: column;
    background: var(--color-editor-background);
  }

  header {
    display: flex;
    align-items: center;
    gap: var(--space-12);
    min-height: 44px;
    padding: 0 var(--space-16);
    background: var(--color-editor-gutter);
    border-bottom: 1px solid var(--color-editor-line);
  }

  .places {
    display: flex;
    gap: var(--space-2);
  }

  .places button {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    color: var(--color-editor-text);
    background: none;
    border: 1px solid var(--color-editor-line);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .places button:disabled {
    opacity: var(--opacity-disabled);
    cursor: default;
  }

  .back {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    height: 28px;
    padding: 0 var(--space-12);
    color: var(--color-editor-text);
    background: none;
    border: 1px solid var(--color-editor-line-number);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .back:hover {
    color: var(--color-text-strong);
    border-color: var(--color-editor-function);
  }

  .from {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .actions {
    display: flex;
    flex: none;
    gap: var(--space-8);
    margin-left: auto;
  }

  .views + .actions {
    margin-left: 0;
  }

  .actions button {
    height: 28px;
    padding: 0 var(--space-12);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-editor-text);
    background: none;
    border: 1px solid var(--color-editor-line-number);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .actions button:hover {
    color: var(--color-text-strong);
    border-color: var(--color-editor-function);
  }

  .views {
    display: flex;
    flex: none;
    margin-left: auto;
    overflow: hidden;
    border: 1px solid var(--color-editor-line);
    border-radius: var(--radius-md);
  }

  .views button {
    height: 26px;
    padding: 0 var(--space-12);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .views button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  h2 {
    margin: 0;
    font-family: var(--font-code);
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    white-space: nowrap;
  }

  .folder {
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-editor-line-number);
    text-overflow: ellipsis;
    white-space: nowrap;
    /* A long path loses its start, not the folder the file is in. */
    direction: rtl;
    text-align: left;
  }
</style>
