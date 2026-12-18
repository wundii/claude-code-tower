<script lang="ts">
  // A block of source code from an answer, coloured by its language, with a button that
  // copies it.
  import type { Snippet } from 'svelte';
  import type { CodePlace, CodeToken } from './bridge';
  import { fold, highlightedLines, plainLines } from './codeLines';
  import { withTokens } from './codeTokens';
  import JumpTargets from './JumpTargets.svelte';
  import { highlight } from './highlight';
  import type { Translate } from './i18n';

  let {
    code,
    language,
    t,
    numbered = false,
    marked = null,
    foldAt,
    wrapped = false,
    flush = false,
    tokens = null,
    jumpFrom,
    onJump,
    children,
    drawn,
  }: {
    code: string;
    language: string;
    t: Translate;
    /** Counts the lines in front of the code. */
    numbered?: boolean;
    /** The numbered lines to mark, the first and the last one. */
    marked?: { from: number; to: number } | null;
    /**
     * Shows only this many lines of longer code, with a button below for the others.
     * Copying always takes all of it.
     */
    foldAt?: number;
    /** Breaks long lines and marks where they go on, instead of scrolling sideways. */
    wrapped?: boolean;
    /** The children reach to the edges of the block. */
    flush?: boolean;
    /** The colours a language server gives the names (spec 0035, F1). */
    tokens?: CodeToken[] | null;
    /** Where the name at a place is defined; lines and columns count from 0 (spec 0035, S1). */
    jumpFrom?: (line: number, column: number) => Promise<CodePlace[]>;
    /** Strg+Klick on the name at a place goes to this definition of it (S2, S3). */
    onJump?: (line: number, column: number, place: CodePlace) => void;
    /** Drawn instead of the code, for a block whose code is a document. Copying takes the code. */
    children?: Snippet;
    /** The children draw what the code describes, under this name; a switch shows the code. */
    drawn?: string;
  } = $props();

  /** How long the button says that the code was copied. */
  const COPIED_MS = 1500;

  let unfolded = $state(false);
  /** The code is shown in place of what the children draw. */
  let asCode = $state(false);
  /** How much of broken lines a folded block shows: a single line can fill many rows. */
  const FOLD_CHARACTERS = 4000;

  const start = $derived(
    fold(code, foldAt ?? Infinity, foldAt !== undefined && wrapped ? FOLD_CHARACTERS : Infinity),
  );
  const folded = $derived(start.shortened && !unfolded);
  const shownCode = $derived(folded ? start.code : code);

  const html = $derived.by(() => {
    const coloured = highlight(shownCode, language);
    return coloured !== null && tokens ? withTokens(coloured, shownCode, tokens) : coloured;
  });
  let copied = $state(false);

  const lineCount = $derived(shownCode.replace(/\n$/, '').split('\n').length);
  const first = $derived(marked?.from ?? lineCount + 1);
  const last = $derived(marked?.to ?? lineCount);

  /** The numbers from one line to another, each on its own line. */
  function numbers(from: number, to: number): string {
    return Array.from({ length: Math.max(0, to - from + 1) }, (_, line) => from + line).join('\n');
  }

  /** The name under the pointer, of those a language server coloured. */
  let hovered: HTMLElement | null = null;
  /** The name that Strg+Klick jumps from, with where to. */
  let ready: { name: HTMLElement; line: number; column: number; places: CodePlace[] } | null = null;
  /** Several definitions to choose from (S3). */
  let choosing = $state<{
    line: number;
    column: number;
    places: CodePlace[];
    x: number;
    y: number;
  } | null>(null);
  let asking = 0;

  function nameAt(target: EventTarget | null): HTMLElement | null {
    return target instanceof Element ? target.closest<HTMLElement>('.token[data-at]') : null;
  }

  /** With Strg held, a name with a definition is underlined (S1). */
  async function look(name: HTMLElement | null, control: boolean) {
    if (ready && (ready.name !== name || !control)) {
      ready.name.classList.remove('jump');
      ready = null;
    }
    if (!control || !name || !jumpFrom || ready) return;

    const [line = 0, column = 0] = (name.dataset.at ?? '').split(':').map(Number);
    const asked = ++asking;
    const places = await jumpFrom(line, column);
    if (asked !== asking || hovered !== name || places.length === 0) return;
    name.classList.add('jump');
    ready = { name, line, column, places };
  }

  function onPointer(event: MouseEvent) {
    hovered = nameAt(event.target);
    void look(hovered, event.ctrlKey);
  }

  function onClick(event: MouseEvent) {
    if (!event.ctrlKey || !ready || nameAt(event.target) !== ready.name || !onJump) return;
    event.preventDefault();
    const { line, column, places } = ready;
    const [only] = places;
    if (places.length === 1 && only) onJump(line, column, only);
    else choosing = { line, column, places, x: event.clientX, y: event.clientY };
  }

  function choose(place: CodePlace) {
    if (!choosing) return;
    const { line, column } = choosing;
    choosing = null;
    onJump?.(line, column, place);
  }

  async function copy() {
    await navigator.clipboard.writeText(code);

    copied = true;
    setTimeout(() => (copied = false), COPIED_MS);
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Control') void look(hovered, true);
  }}
  onkeyup={(event) => {
    if (event.key === 'Control') void look(hovered, false);
  }}
/>

<div class="block">
  <div class="head">
    <span class="language">{language}</span>
    {#if children && drawn}
      <div class="views" role="group" aria-label={t('file.view_label')}>
        <button type="button" aria-pressed={!asCode} onclick={() => (asCode = false)}>
          {drawn}
        </button>
        <button type="button" aria-pressed={asCode} onclick={() => (asCode = true)}>
          {t('console.code.code')}
        </button>
      </div>
    {/if}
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
  {#if children && !(drawn && asCode)}
    <div class="document" class:flush>{@render children()}</div>
  {:else}
    <!-- Strg+Klick on a name is for the mouse; the keyboard has the search to find it. -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      class="code"
      onmousemove={jumpFrom ? onPointer : undefined}
      onmouseleave={jumpFrom
        ? () => {
            hovered = null;
            void look(null, false);
          }
        : undefined}
      onclick={jumpFrom ? onClick : undefined}
    >
      {#if numbered}
        <!-- Without a break between the elements: in a <pre> it would be seen. -->
        <pre class="numbers" class:marking={marked !== null} aria-hidden="true">{numbers(
            1,
            first - 1,
          )}{#if marked}<span class="marked">{numbers(first, last)}</span>{numbers(
              last + 1,
              lineCount,
            )}{/if}</pre>
      {/if}
      {#if wrapped}
        <!-- Without a break between the elements: in a <pre> it would be seen. -->
        <pre><code class="wrapped syntax {language.toLowerCase()}"
            >{#if html !== null}{#each highlightedLines(html) as line, index (index)}<!-- eslint-disable-next-line svelte/no-at-html-tags --><span
                  class="line">{@html line}</span
                >{/each}{:else}{#each plainLines(shownCode) as line, index (index)}<span
                  class="line">{line}</span
                >{/each}{/if}</code
          ></pre>
      {:else if html !== null}
        <!-- The HTML comes from highlight(), which escapes everything but its own spans. -->
        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
        <pre><code class="syntax {language.toLowerCase()}">{@html html}</code></pre>
      {:else}
        <pre><code>{shownCode}</code></pre>
      {/if}
    </div>
    {#if start.shortened}
      <button type="button" class="fold" onclick={() => (unfolded = !unfolded)}>
        {#if !folded}
          {t('console.code.fewer_lines')}
        {:else if start.hiddenLines > 0}
          {t('console.code.more_lines', { count: `${start.hiddenLines}` })}
        {:else}
          {t('console.code.show_all')}
        {/if}
      </button>
    {/if}
  {/if}
</div>

{#if choosing}
  <JumpTargets
    places={choosing.places}
    x={choosing.x}
    y={choosing.y}
    {t}
    onChoose={choose}
    onClose={() => (choosing = null)}
  />
{/if}

<style>
  /* Every code block has the editor's colours ("One Dark"), as code reads in an editor;
     the parts of the code take theirs from the global styles (syntax.css). */
  .block {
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

  .views {
    display: flex;
    margin-left: auto;
    overflow: hidden;
    border: 1px solid var(--color-surface-line);
    border-radius: 6px;
  }

  .head .views button {
    width: auto;
    height: 22px;
    padding: 0 10px;
    font: inherit;
    font-size: 11px;
    color: var(--color-text-muted);
    background: none;
    border: 0;
    border-radius: 0;
    cursor: pointer;
  }

  .head .views button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) 26%, transparent);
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

  .document.flush {
    display: block;
    padding: 0;
  }

  .code {
    display: flex;
    min-width: 0;
  }

  /* With Strg held, a name with a definition reads as a link (spec 0035, S1). */
  .code :global(.token.jump) {
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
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

  /* A band over the marked lines that reaches from their numbers over the code. */
  pre.marking {
    overflow: visible;
  }

  .marked {
    position: relative;
    display: block;
    color: var(--color-editor-text);
  }

  .marked::after {
    position: absolute;
    inset: 0 auto 0 -12px;
    z-index: 1;
    width: 200vw;
    pointer-events: none;
    content: '';
    background: color-mix(in srgb, var(--color-editor-function) 12%, transparent);
    box-shadow: inset 3px 0 var(--color-editor-function);
  }

  code {
    font-family: var(--font-code);
    font-size: 13px;
    line-height: 1.55;
    white-space: pre;
    color: var(--color-text-normal);
  }

  /* Broken lines: what goes on is set in and has an arrow in front of it, so it reads as one
     line. Rows of whole pixels keep the arrows beside their rows, however many there are. */
  .wrapped {
    --row: 20px;
    --indent: 2.5ch;

    line-height: var(--row);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .line {
    position: relative;
    display: block;
    min-height: var(--row);
    padding-left: var(--indent);
    text-indent: calc(-1 * var(--indent));
  }

  .line::before {
    --arrow: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='20' fill='none' stroke='%23000' stroke-width='1.3'%3E%3Cpath d='M2.500 5v5.500h8M7.500 7.500l3 3-3 3'/%3E%3C/svg%3E");

    position: absolute;
    top: var(--row);
    bottom: 0;
    left: 0;
    width: 14px;
    content: '';
    background: var(--color-editor-function);
    -webkit-mask: var(--arrow) 0 0 / 14px 20px repeat-y;
    mask: var(--arrow) 0 0 / 14px 20px repeat-y;
  }

  /* The button that shows the other lines of a long block, across its whole width. */
  .fold {
    display: block;
    width: 100%;
    height: auto;
    padding: 6px 14px;
    font-family: var(--font-code);
    font-size: 12px;
    color: var(--color-editor-function);
    text-align: left;
    background: var(--color-editor-gutter);
    border: none;
    border-top: 1px solid var(--color-surface-line);
    border-radius: 0;
  }

  .fold:hover {
    color: var(--color-editor-text);
    border-color: var(--color-surface-line);
  }
</style>
