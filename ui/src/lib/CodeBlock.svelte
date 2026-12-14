<script lang="ts">
  // A block of source code from an answer, coloured by its language, with a button that
  // copies it.
  import type { Snippet } from 'svelte';
  import { highlight } from './highlight';
  import type { Translate } from './i18n';

  let {
    code,
    language,
    t,
    numbered = false,
    children,
  }: {
    code: string;
    language: string;
    t: Translate;
    /** Counts the lines in front of the code. */
    numbered?: boolean;
    /** Drawn instead of the code, for a block whose code is a document. Copying takes the code. */
    children?: Snippet;
  } = $props();

  /** How long the button says that the code was copied. */
  const COPIED_MS = 1500;

  const html = $derived(highlight(code, language));
  let copied = $state(false);

  // A line break at the very end starts no line of its own.
  const lineCount = $derived(code.replace(/\n$/, '').split('\n').length);
  const numbers = $derived(Array.from({ length: lineCount }, (_, line) => line + 1).join('\n'));

  async function copy() {
    await navigator.clipboard.writeText(code);

    copied = true;
    setTimeout(() => (copied = false), COPIED_MS);
  }
</script>

<div class="block">
  <div class="head">
    <span class="language">{language}</span>
    <button
      type="button"
      class:copied
      title={copied ? t('console.code.copied') : t('console.code.copy')}
      aria-label={copied ? t('console.code.copied') : t('console.code.copy')}
      onclick={() => void copy()}
    >
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
        {#if copied}
          <path d="M2.5 7.5l3 3 6-7" stroke="currentColor" stroke-width="1.6" />
        {:else}
          <rect x="4.5" y="4.5" width="8" height="8" rx="1.5" stroke="currentColor" />
          <path d="M9.5 2.5h-6a1 1 0 0 0-1 1v6" stroke="currentColor" />
        {/if}
      </svg>
    </button>
  </div>
  {#if children}
    <div class="document">{@render children()}</div>
  {:else}
    <div class="code">
      {#if numbered}
        <pre class="numbers" aria-hidden="true">{numbers}</pre>
      {/if}
      {#if html !== null}
        <!-- The HTML comes from highlight(), which escapes everything but its own spans. -->
        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
        <pre><code class={language.toLowerCase()}>{@html html}</code></pre>
      {:else}
        <pre><code>{code}</code></pre>
      {/if}
    </div>
  {/if}
</div>

<style>
  /* Every code block has the editor's colours ("One Dark"), as code reads in an editor. */
  .block {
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

    max-width: 100%;
    overflow: hidden;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 30px;
    padding: 0 6px 0 14px;
    font-family: var(--font-code);
    font-size: 11px;
    color: var(--color-editor-line-number);
    background: var(--color-editor-gutter);
    border-bottom: 1px solid var(--color-surface-line);
    /* Marking the code does not take the head with it. */
    user-select: none;
  }

  button {
    display: grid;
    place-items: center;
    width: 26px;
    height: 22px;
    padding: 0;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 5px;
    cursor: pointer;
    transition:
      color 150ms,
      border-color 150ms;
  }

  button:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  button.copied {
    color: var(--color-feedback-success);
    border-color: var(--color-feedback-success);
  }

  .document {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
  }

  .code {
    display: flex;
    min-width: 0;
  }

  pre {
    flex: 1;
    min-width: 0;
    margin: 0;
    padding: 12px 14px;
    overflow-x: auto;
  }

  pre.numbers {
    flex: none;
    padding-right: 12px;
    padding-left: 12px;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: 13px;
    line-height: 1.55;
    color: var(--code-line-number, var(--color-text-faint));
    text-align: right;
    background: var(--code-gutter, transparent);
    border-right: 1px solid var(--color-surface-line);
    user-select: none;
  }

  code {
    font-family: var(--font-code);
    font-size: 13px;
    line-height: 1.55;
    white-space: pre;
    color: var(--color-text-normal);
  }

  /* The classes highlight.js puts on the parts of the code. */
  code :global(.hljs-keyword),
  code :global(.hljs-selector-tag),
  code :global(.hljs-meta),
  code :global(.hljs-doctag),
  code :global(.hljs-deletion),
  /* PHP's `static`, which highlight.js counts as built in, is a modifier there. */
  code.php :global(.hljs-built_in) {
    color: var(--color-syntax-keyword);
  }

  code :global(.hljs-string),
  code :global(.hljs-regexp),
  code :global(.hljs-addition) {
    color: var(--color-syntax-string);
  }

  code :global(.hljs-number),
  code :global(.hljs-literal),
  code :global(.hljs-symbol),
  code :global(.hljs-bullet) {
    color: var(--color-syntax-number);
  }

  code :global(.hljs-comment),
  code :global(.hljs-quote) {
    font-style: italic;
    color: var(--color-syntax-comment);
  }

  code :global(.hljs-title),
  code :global(.hljs-name),
  code :global(.hljs-section),
  code :global(.hljs-selector-id),
  code :global(.hljs-selector-class) {
    color: var(--color-syntax-function);
  }

  code :global(.hljs-type),
  code :global(.hljs-built_in),
  code :global(.hljs-title.class_) {
    color: var(--color-syntax-type);
  }

  code :global(.hljs-variable),
  code :global(.hljs-attr),
  code :global(.hljs-attribute),
  code :global(.hljs-property),
  code :global(.hljs-template-variable) {
    color: var(--color-syntax-variable);
  }

  /* highlight.js calls the return type of a function a title as well; it is a type. */
  code :global(.hljs-function > .hljs-title ~ .hljs-title) {
    color: var(--color-syntax-keyword);
  }
</style>
