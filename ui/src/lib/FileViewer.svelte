<script lang="ts">
  // A file to look at, in place of the console: its text with line numbers, coloured like in
  // an editor, or the picture it is. A Markdown file is shown as the document it describes; its
  // source is one click away. Tower only shows files; it never changes them.
  import AnswerText from './AnswerText.svelte';
  import type { Locale } from './bridge';
  import CodeBlock from './CodeBlock.svelte';
  import type { FileViewState } from './fileView.svelte';
  import { splitFrontMatter } from './frontMatter';
  import type { Translate } from './i18n';
  import ImageView from './ImageView.svelte';
  import { findPlace } from './linePlace';
  import { provideImages } from './markdownImages';
  import PdfView from './PdfView.svelte';

  let { file, locale, t }: { file: FileViewState; locale: Locale; t: Translate } = $props();

  // A document shows the pictures it names.
  provideImages((source) => file.loadImage(source));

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
  /** A Markdown file opens as a document. */
  let asSource = $state(false);
  const document = $derived(view?.kind === 'text' ? splitFrontMatter(view.text) : null);

  /** The lines to begin at, where they are in the file now. */
  const marked = $derived(
    view?.kind === 'text' && file.place !== null ? findPlace(view.text, file.place) : null,
  );
  let body = $state<HTMLDivElement>();

  // Only the source has lines.
  $effect(() => {
    if (file.place !== null) asSource = true;
  });

  // Brings the lines into view, with some of what stands before them. Not with
  // `scrollIntoView`: it would scroll the place the viewer slides into, too.
  $effect(() => {
    if (marked === null || !body || (isMarkdown && !asSource)) return;

    const lines = body.querySelector('.marked');
    if (!lines) return;

    const above = lines.getBoundingClientRect().top - body.getBoundingClientRect().top;
    body.scrollTop += above - body.clientHeight / 4;
  });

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
        <button type="button" aria-pressed={!asSource} onclick={() => (asSource = false)}>
          {t('file.preview')}
        </button>
        <button type="button" aria-pressed={asSource} onclick={() => (asSource = true)}>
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

  <div
    bind:this={body}
    class="body"
    class:source={!isMarkdown || asSource}
    class:still={view?.kind === 'image' || view?.kind === 'pdf'}
  >
    {#if view?.kind === 'image'}
      <ImageView
        picture={view}
        {locale}
        {t}
        onShow={(shown) => void file.open(shown, file.projectPath)}
        loadThumb={(shown) => file.loadPicture(shown)}
      />
    {:else if view?.kind === 'pdf'}
      {#key view}
        <PdfView pdf={view} {file} {locale} {t} />
      {/key}
    {:else if view?.kind === 'text' && isMarkdown && !asSource && document}
      <article class="document">
        {#if document.frontMatter !== null}
          <div class="front-matter" aria-label={t('file.front_matter')}>
            <CodeBlock code={document.frontMatter} language="yaml" {t} />
          </div>
        {/if}
        <AnswerText text={document.body} {t} />
      </article>
      {#if view.shortened}
        <p>{t('file.shortened')}</p>
      {/if}
    {:else if view?.kind === 'text'}
      <CodeBlock code={view.text} language={view.language} numbered {marked} {t} />
      {#if view.shortened}
        <p>{t('file.shortened')}</p>
      {/if}
    {:else if view?.kind === 'missing'}
      <p>{t('file.missing')}</p>
    {:else if view?.kind === 'notText'}
      <p>{t('file.not_text')}</p>
    {/if}
  </div>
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

  .document {
    max-width: 820px;
    padding: 22px 28px 40px;
  }

  .front-matter {
    margin-bottom: 18px;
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

  .body {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  /* A picture fills the room and moves in it; nothing scrolls. */
  .body.still {
    overflow: hidden;
  }

  /* The code fills the view: no frame of its own. */
  .body.source :global(.block) {
    border: 0;
    border-radius: 0;
  }

  p {
    margin: 16px;
    color: var(--color-editor-text);
  }
</style>
