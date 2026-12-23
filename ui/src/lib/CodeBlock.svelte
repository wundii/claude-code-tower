<script lang="ts">
  // A block of source code from an answer, coloured by its language, with a button that
  // copies it.
  import type { Snippet } from 'svelte';
  import Button from './Button.svelte';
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
    alsoMarked = [],
    foldAt,
    wrapped = false,
    flush = false,
    tokens = null,
    jumpFrom,
    onJump,
    children,
    headless = false,
  }: {
    code: string;
    language: string;
    t: Translate;
    /** Counts the lines in front of the code. */
    numbered?: boolean;
    /** The numbered lines to mark, the first and the last one. */
    marked?: { from: number; to: number } | null;
    /** More lines to mark, e.g. the other places of a change. The view begins at `marked`. */
    alsoMarked?: { from: number; to: number }[];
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
    /** Without the head with the language and the copy button: who shows it has its own. */
    headless?: boolean;
  } = $props();

  /** How long the button says that the code was copied. */
  const COPIED_MS = 1500;

  let unfolded = $state(false);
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

  /** The numbers from one line to another, each on its own line. */
  function numbers(from: number, to: number): string {
    return Array.from({ length: Math.max(0, to - from + 1) }, (_, line) => from + line).join('\n');
  }

  /** The numbers of all lines in pieces, by turns not marked and marked. */
  const numberPieces = $derived.by(() => {
    const bands = [...(marked ? [marked] : []), ...alsoMarked].sort(
      (one, other) => one.from - other.from,
    );
    const pieces: { marked: boolean; text: string }[] = [];
    let next = 1;
    for (const band of bands) {
      const from = Math.max(band.from, next);
      const to = Math.min(band.to, lineCount);
      // It lies in a band before it, or behind the lines that are shown.
      if (from > to) continue;

      if (from > next) pieces.push({ marked: false, text: numbers(next, from - 1) });
      pieces.push({ marked: true, text: numbers(from, to) });
      next = to + 1;
    }
    if (next <= lineCount) pieces.push({ marked: false, text: numbers(next, lineCount) });

    return pieces;
  });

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

<div class="block" class:headless>
  {#if !headless}
    <div class="head">
      <span class="language">{language}</span>
      <Button
        variant="quiet"
        size="sm"
        icon
        tone={copied ? 'success' : undefined}
        label={copied ? t('console.code.copied') : t('console.code.copy')}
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
      </Button>
    </div>
  {/if}
  {#if children}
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
        <!-- prettier-ignore -->
        <pre class="numbers" class:marking={marked !== null} aria-hidden="true">{#each numberPieces as piece, index (index)}{#if piece.marked}<span class="marked">{piece.text}</span>{:else}{piece.text}{/if}{/each}</pre>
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
    border-radius: var(--radius-lg);
  }

  .block.headless {
    border: 0;
    border-radius: 0;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-12);
    min-height: 30px;
    padding: 0 var(--space-6) 0 var(--space-16);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-editor-line-number);
    background: var(--color-editor-gutter);
    border-bottom: 1px solid var(--color-surface-line);
    /* Marking the code does not take the head with it. */
    user-select: none;
  }

  .document {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    padding: var(--space-16);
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
    padding: var(--space-12) var(--space-16);
    overflow-x: auto;
  }

  pre.numbers {
    flex: none;
    padding-right: var(--space-12);
    padding-left: var(--space-12);
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-md);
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
    background: color-mix(in srgb, var(--color-editor-function) var(--tint-hover), transparent);
    box-shadow: inset 3px 0 var(--color-editor-function);
  }

  code {
    font-family: var(--font-code);
    font-size: var(--font-size-md);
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
    padding: var(--space-6) var(--space-16);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-editor-function);
    text-align: left;
    background: var(--color-editor-gutter);
    border: none;
    border-top: 1px solid var(--color-surface-line);
    cursor: pointer;
    transition: color var(--motion-fast) var(--ease);
  }

  .fold:hover {
    color: var(--color-editor-text);
  }
</style>
