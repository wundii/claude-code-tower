<script lang="ts">
  // A file to look at, in place of the console: its text with line numbers, coloured like in
  // an editor, or the picture it is. A Markdown file is shown as the document it describes; its
  // source is one click away. Tower only shows files; it never changes them.
  import type { Locale } from './bridge';
  import FileContent from './FileContent.svelte';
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

  let backButton = $state<HTMLButtonElement>();

  // Without `preventScroll` the browser would scroll the place the viewer slides into to
  // bring the button into sight, while the viewer still lies beside it: the viewer would
  // jump ahead and then slide on from there.
  $effect(() => backButton?.focus({ preventScroll: true }));
</script>

<!-- In the capture phase, so that Escape closes only this view and not what lies under it. -->
<svelte:window
  onkeydowncapture={(event) => {
    if (event.key !== 'Escape') return;

    event.stopPropagation();
    file.close();
  }}
/>

<section class="viewer" aria-label={t('file.open', { path })}>
  <header>
    <button type="button" class="back" bind:this={backButton} onclick={() => file.close()}>
      <svg aria-hidden="true" width="7" height="12" viewBox="0 0 7 12" fill="none">
        <path d="M6 1L1 6l5 5" stroke="currentColor" stroke-width="1.6" />
      </svg>
      {t('console.tool.back')}
    </button>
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

  <FileContent {file} {locale} {t} onShow={(shown) => void file.open(shown, file.projectPath)} />
</section>

<style>
  /* The view has the editor's colours: everything inside it that asks for the app's colours
     gets these instead. */
  .viewer {
    --color-text-normal: var(--color-editor-text);
    --color-surface-panel: var(--color-editor-background);
    --color-surface-line: var(--color-editor-line);
    --color-surface-line-strong: var(--color-editor-line);
    --code-line-number: var(--color-editor-line-number);
    --code-gutter: var(--color-editor-background);

    position: absolute;
    inset: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    background: var(--color-editor-background);
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 0 16px;
    background: var(--color-editor-gutter);
    border-bottom: 1px solid var(--color-editor-line);
  }

  .back {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 28px;
    padding: 0 12px;
    color: var(--color-editor-text);
    background: none;
    border: 1px solid var(--color-editor-line-number);
    border-radius: 6px;
    cursor: pointer;
  }

  .back:hover {
    color: var(--color-text-strong);
    border-color: var(--color-editor-function);
  }

  .from {
    font-size: 12px;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .actions {
    display: flex;
    flex: none;
    gap: 8px;
    margin-left: auto;
  }

  .views + .actions {
    margin-left: 0;
  }

  .actions button {
    height: 28px;
    padding: 0 12px;
    font: inherit;
    font-size: 12px;
    color: var(--color-editor-text);
    background: none;
    border: 1px solid var(--color-editor-line-number);
    border-radius: 6px;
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
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 6px;
  }

  .views button {
    height: 26px;
    padding: 0 12px;
    font: inherit;
    font-size: 12px;
    color: var(--color-text-muted);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .views button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) 26%, transparent);
  }

  h2 {
    margin: 0;
    font-family: var(--font-code);
    font-size: 14px;
    font-weight: 600;
    color: var(--color-text-strong);
    white-space: nowrap;
  }

  .folder {
    overflow: hidden;
    font-family: var(--font-code);
    font-size: 12px;
    color: var(--color-editor-line-number);
    text-overflow: ellipsis;
    white-space: nowrap;
    /* A long path loses its start, not the folder the file is in. */
    direction: rtl;
    text-align: left;
  }
</style>
