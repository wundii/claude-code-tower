<script lang="ts">
  // A file to look at, in place of the console: its text with line numbers, coloured like in
  // an editor, or the picture it is. A Markdown file is shown as the document it describes; its source is one
  // click away. Tower only shows files; it never changes them.
  import AnswerText from './AnswerText.svelte';
  import type { Locale } from './bridge';
  import CodeBlock from './CodeBlock.svelte';
  import type { FileViewState } from './fileView.svelte';
  import { splitFrontMatter } from './frontMatter';
  import type { Translate } from './i18n';
  import ImageView from './ImageView.svelte';
  import { provideImages } from './markdownImages';

  let { file, locale, t }: { file: FileViewState; locale: Locale; t: Translate } = $props();

  // A document shows the pictures it names.
  provideImages((source) => file.loadImage(source));

  const view = $derived(file.view);
  // While the text is on its way, the path that was asked for stands in.
  const path = $derived(
    view?.kind === 'text' || view?.kind === 'image' ? view.path : (file.path ?? ''),
  );
  const name = $derived(path.split('/').pop() ?? path);
  const folder = $derived(path.slice(0, path.length - name.length));

  const isMarkdown = $derived(view?.kind === 'text' && view.language === 'markdown');
  /** A Markdown file opens as a document. */
  let asSource = $state(false);
  const document = $derived(view?.kind === 'text' ? splitFrontMatter(view.text) : null);

  let backButton = $state<HTMLButtonElement>();

  $effect(() => backButton?.focus());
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
    <span class="folder">{folder}</span>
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
    <button
      type="button"
      class="editor"
      title={t('editor.open')}
      aria-label={t('editor.open')}
      onclick={() => void file.openInEditor(path, file.projectPath)}
    >
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
        <path d="M8 2.5h3.5V6M11.5 2.5L6.5 7.5" stroke="currentColor" stroke-width="1.3" />
        <path d="M5.5 3.5h-3v8h8v-3" stroke="currentColor" stroke-width="1.3" />
      </svg>
    </button>
  </header>

  <div class="body" class:source={!isMarkdown || asSource} class:still={view?.kind === 'image'}>
    {#if view?.kind === 'image'}
      <ImageView
        picture={view}
        {locale}
        {t}
        onShow={(shown) => void file.open(shown, file.projectPath)}
        loadThumb={(shown) => file.loadPicture(shown)}
      />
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
      <CodeBlock code={view.text} language={view.language} numbered {t} />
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
  /* The view has the editor's colours: everything inside it that asks for the app's code
     colours gets these instead. */
  .viewer {
    --color-syntax-keyword: var(--color-editor-keyword);
    --color-syntax-string: var(--color-editor-string);
    --color-syntax-number: var(--color-editor-number);
    --color-syntax-comment: var(--color-editor-comment);
    --color-syntax-function: var(--color-editor-function);
    --color-syntax-type: var(--color-editor-type);
    --color-syntax-variable: var(--color-editor-variable);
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

  .views + .editor {
    margin-left: 8px;
  }

  .document {
    max-width: 820px;
    padding: 22px 28px 40px;
  }

  .front-matter {
    margin-bottom: 18px;
  }

  .editor {
    flex: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 28px;
    margin-left: auto;
    padding: 0;
    color: var(--color-editor-text);
    background: none;
    border: 1px solid transparent;
    border-radius: 6px;
    cursor: pointer;
  }

  .editor:hover {
    color: var(--color-text-strong);
    border-color: var(--color-editor-function);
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
