<script lang="ts">
  // A diff, drawn the same way wherever Tower shows one (spec 0019, G3 and G4): a row per
  // line with its numbers in the old and the new state, a row per section with its place.
  // What cannot be taken apart into rows stands there as text. Like a code block it has the
  // editor's colours ("One Dark"), each line coloured by the language of the file.
  import type { Snippet } from 'svelte';
  import CodeBlock from './CodeBlock.svelte';
  import {
    diffLines,
    firstLines,
    foldUnchanged,
    indexOfLine,
    lineAt,
    splitRows,
    type DiffLines,
    type DiffRow,
    type LineAt,
    type SectionPlace,
  } from './diffLines';
  import { highlight } from './highlight';
  import type { Translate } from './i18n';
  import { changedParts, escapeHtml, markParts } from './lineChanges';
  import { placeOfSection, type LinePlace } from './linePlace';

  let {
    diff = '',
    lines: given,
    numbered = true,
    language = '',
    most,
    onPlace,
    split = false,
    fold = false,
    fresh = [],
    onPick,
    picked = null,
    below,
    hasBelow,
    t,
  }: {
    diff?: string;
    /** The lines of the diff, if they are known already. They count instead of `diff`. */
    lines?: DiffLines;
    /** Off for a diff that does not say where its lines lie. */
    numbered?: boolean;
    /** The language of the file, in the names code blocks use. Empty if not known. */
    language?: string;
    /** Only so many lines from the start are drawn. All if it is left out. */
    most?: number;
    /** Shows the file at the lines of a section. Without it a section only names them. */
    onPlace?: (place: LinePlace) => void;
    /** The old state on the left and the new one on the right, instead of line below line. */
    split?: boolean;
    /** Long stretches of unchanged lines are folded into a row that opens them (spec 0027, D3). */
    fold?: boolean;
    /** Lines of the new state that get a yellow edge: new since the user's review (spec 0027, D5). */
    fresh?: number[];
    /**
     * The numbers of the lines can be clicked: one line, or several by dragging over them or
     * with Shift (spec 0027, K1). Gives the first and the last line in the order of the diff.
     */
    onPick?: (from: LineAt, to: LineAt) => void;
    /** The lines picked, from the first to the last; they are marked. */
    picked?: { from: LineAt; to: LineAt } | null;
    /** What stands below a line, for instance its comments (spec 0027, I1). */
    below?: Snippet<[LineAt]>;
    /** Which lines have something below them; they are never folded. */
    hasBelow?: (line: LineAt) => boolean;
    t: Translate;
  } = $props();

  const lines = $derived(given ?? diffLines(diff));
  const freshLines = $derived(new Set(fresh));

  function isFresh(row: DiffRow): boolean {
    return (row.kind === 'added' || row.kind === 'same') && freshLines.has(row.newLine);
  }
  const rows = $derived(lines === null ? [] : firstLines(lines.rows, most));

  type LineRow = Exclude<DiffRow, { kind: 'section' }>;

  const pickedRows = $derived.by(() => {
    if (!picked) return new Set<DiffRow>();
    const ends = [indexOfLine(rows, picked.from), indexOfLine(rows, picked.to)];
    if (ends.some((end) => end < 0)) return new Set<DiffRow>();
    const [first, last] = ends.sort((one, other) => one - other) as [number, number];
    return new Set<DiffRow>(rows.slice(first, last + 1));
  });

  function standsBelow(row: DiffRow | null): row is LineRow {
    return row !== null && row.kind !== 'section' && (hasBelow?.(lineAt(row)) ?? false);
  }

  /** Where a drag over the numbers started; Shift starts it at the line picked last. */
  let pickFrom: LineAt | null = null;
  let pickedLast: LineAt | null = null;

  function pickDown(row: LineRow, event: PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    pickFrom = event.shiftKey && pickedLast ? pickedLast : lineAt(row);
  }

  function pickUp(row: LineRow) {
    if (!pickFrom || !onPick) return;
    pick(pickFrom, lineAt(row));
  }

  /** The keyboard picks one line. */
  function pickKey(row: LineRow, event: MouseEvent) {
    if (event.detail === 0) pick(lineAt(row), lineAt(row));
  }

  function pick(from: LineAt, to: LineAt) {
    pickFrom = null;
    const [first, last] =
      indexOfLine(rows, from) <= indexOfLine(rows, to) ? [from, to] : [to, from];
    pickedLast = to;
    onPick?.(first, last);
  }

  /** The folds the user opened, by their place; a new diff starts with all closed. */
  let opened = $state.raw<number[]>([]);
  $effect.pre(() => {
    void lines;
    opened = [];
  });

  const shownRows = $derived(
    foldUnchanged(
      rows,
      (row) => fold && row.kind === 'same' && !standsBelow(row) && !pickedRows.has(row),
      opened,
      (row) => row.kind === 'section',
    ),
  );
  const shownPairs = $derived(
    split
      ? foldUnchanged(
          splitRows(rows),
          ({ row }) =>
            fold &&
            row.kind === 'pair' &&
            row.left !== null &&
            row.left === row.right &&
            !standsBelow(row.left) &&
            !pickedRows.has(row.left),
          opened,
          ({ row }) => row.kind === 'section',
        )
      : [],
  );

  /** What differs within the changed lines. */
  const parts = $derived(changedParts(lines?.rows ?? []));

  /** The line as HTML, coloured and with its changed parts marked; `null` for plain text. */
  function drawn(row: Exclude<DiffRow, { kind: 'section' }>): string | null {
    const html = highlight(row.text, language);
    const changed = parts.get(row) ?? [];

    return changed.length === 0 ? html : markParts(html ?? escapeHtml(row.text), changed);
  }

  function placeText(place: SectionPlace): string {
    switch (place.kind) {
      case 'new':
        return t('diff.new_file', { count: `${place.count}` });
      case 'gone':
        return t('diff.gone_file', { count: `${place.count}` });
      case 'lines':
        return place.from === place.to
          ? t('diff.line', { line: `${place.from}` })
          : t('diff.lines', { from: `${place.from}`, to: `${place.to}` });
    }
  }
</script>

{#snippet section(row: DiffRow & { kind: 'section' }, index: number)}
  {@const place = lines ? placeOfSection(lines.rows, index) : null}
  <div class="section">
    {#if onPlace && place}
      <button type="button" class="place" onclick={() => onPlace(place)}>
        {placeText(row.place)}
      </button>
    {:else}
      <span class="place">{placeText(row.place)}</span>
    {/if}
    <span class="context">{row.context}</span>
  </div>
{/snippet}

{#snippet content(row: Exclude<DiffRow, { kind: 'section' }>)}
  {@const html = drawn(row)}
  <span class="sign">{row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ''}</span>
  {#if html !== null}
    <!-- The HTML comes from highlight() or escapeHtml(), which escape the whole line. -->
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    <span class="text">{@html html}</span>
  {:else}
    <span class="text">{row.text}</span>
  {/if}
{/snippet}

{#snippet number(row: LineRow, shown: number | '', own: boolean)}
  {#if onPick && own}
    <button
      type="button"
      class="number pick"
      aria-label={t('diff.comment_line', {
        line: `${row.kind === 'removed' ? row.oldLine : row.newLine}`,
      })}
      onpointerdown={(event) => pickDown(row, event)}
      onpointerup={() => pickUp(row)}
      onclick={(event) => pickKey(row, event)}
    >
      {shown}
    </button>
  {:else}
    <span class="number">{shown}</span>
  {/if}
{/snippet}

{#snippet belowLine(row: DiffRow | null)}
  {#if below && standsBelow(row)}
    <div class="below">{@render below(lineAt(row))}</div>
  {/if}
{/snippet}

{#snippet half(row: DiffRow | null, side: 'old' | 'new')}
  {#if row === null || row.kind === 'section'}
    <div class="line nothing"></div>
  {:else}
    <div
      class="line {row.kind}"
      class:fresh={side === 'new' && isFresh(row)}
      class:picked={pickedRows.has(row)}
    >
      {@render number(
        row,
        side === 'old' && row.kind !== 'added'
          ? row.oldLine
          : side === 'new' && row.kind !== 'removed'
            ? row.newLine
            : '',
        side === 'old' ? row.kind === 'removed' : row.kind !== 'removed',
      )}
      {@render content(row)}
    </div>
  {/if}
{/snippet}

{#snippet folded(at: number, count: number)}
  <button type="button" class="fold" onclick={() => (opened = [...opened, at])}>
    {t('diff.folded', { count: `${count}` })}
  </button>
{/snippet}

{#if lines === null}
  <div class="raw"><CodeBlock code={diff} language="diff" {t} /></div>
{:else if split}
  <div class="diff split syntax {language.toLowerCase()}">
    {#each shownPairs as shown (shown.at)}
      {#if shown.kind === 'fold'}
        {@render folded(shown.at, shown.count)}
      {:else if shown.item.row.kind === 'section'}
        {@render section(shown.item.row, shown.item.index)}
      {:else}
        {@const pair = shown.item.row}
        <div class="pair">
          {@render half(pair.left, 'old')}
          {@render half(pair.right, 'new')}
        </div>
        {@render belowLine(pair.left)}
        {#if pair.right !== pair.left}{@render belowLine(pair.right)}{/if}
      {/if}
    {/each}
  </div>
{:else}
  <div class="diff syntax {language.toLowerCase()}">
    {#each shownRows as shown (shown.at)}
      {#if shown.kind === 'fold'}
        {@render folded(shown.at, shown.count)}
      {:else if shown.item.kind === 'section'}
        {@render section(shown.item, shown.at)}
      {:else}
        {@const row = shown.item}
        <div class="line {row.kind}" class:fresh={isFresh(row)} class:picked={pickedRows.has(row)}>
          {#if numbered}
            {@render number(row, row.kind === 'added' ? '' : row.oldLine, row.kind === 'removed')}
            {@render number(row, row.kind === 'removed' ? '' : row.newLine, row.kind !== 'removed')}
          {/if}
          {@render content(row)}
        </div>
        {@render belowLine(row)}
      {/if}
    {/each}
  </div>
{/if}

<style>
  .raw {
    padding: var(--space-12);
  }

  /* heightOf() in diffLines.ts knows how high this draws its rows. */
  .diff {
    width: max-content;
    min-width: 100%;
    padding: 0 0 var(--space-8);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    line-height: 20px;
    background: var(--color-editor-background);
  }

  .line {
    display: flex;
  }

  .number {
    flex: none;
    width: 44px;
    padding-right: var(--space-10);
    color: var(--color-editor-line-number);
    text-align: right;
    user-select: none;
  }

  .sign {
    flex: none;
    width: 20px;
    text-align: center;
    user-select: none;
  }

  .text {
    flex: 1;
    padding-right: var(--space-24);
    color: var(--color-editor-text);
    white-space: pre;
  }

  /* Side by side there is half the room, so long lines go on in the next one. */
  .split {
    width: auto;
  }

  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .pair .line {
    min-width: 0;
  }

  .pair .line:last-child {
    border-left: 1px solid var(--color-editor-line);
  }

  .pair .text {
    min-width: 0;
    padding-right: var(--space-10);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .nothing {
    background: color-mix(in srgb, var(--color-editor-gutter) var(--tint-strong), transparent);
  }

  /* As in an editor: the line is tinted, its code keeps the colours of its language. */
  .added {
    background: var(--color-diff-added);
    box-shadow: inset 3px 0 var(--color-editor-string);
  }

  .added .sign,
  .added .number {
    color: var(--color-editor-string);
  }

  .removed {
    background: var(--color-diff-removed);
    box-shadow: inset 3px 0 var(--color-editor-variable);
  }

  .removed .sign,
  .removed .number {
    color: var(--color-editor-variable);
  }

  /* New since the user's last review (spec 0027, D5): a yellow edge on the left. */
  .line.fresh {
    box-shadow: inset 3px 0 var(--color-signal-your-turn);
  }

  /* What changed within the line stands out from the rest of it. The colours of the language
     would be lost on these backgrounds, red on red above all, so the text is white. */
  .text :global(mark),
  .text :global(mark *) {
    color: var(--color-text-strong);
  }

  .text :global(mark) {
    border-radius: var(--radius-sm);
  }

  .added .text :global(mark) {
    background: var(--color-diff-added-part);
  }

  .removed .text :global(mark) {
    background: var(--color-diff-removed-part);
  }

  .section {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    margin: var(--space-6) 0;
    padding: var(--space-4) var(--space-16);
    font-size: var(--font-size-sm);
    color: var(--color-editor-comment);
    background: var(--color-editor-gutter);
    border-block: 1px solid var(--color-editor-line);
  }

  .section:first-child {
    margin-top: 0;
  }

  .place {
    flex: none;
    color: var(--color-editor-function);
  }

  .context {
    white-space: pre;
  }

  button.place {
    padding: 0;
    font: inherit;
    cursor: pointer;
    background: none;
    border: none;
  }

  button.place:hover {
    text-decoration: underline;
  }

  /* A number that can be clicked to comment on its line (spec 0027, K1). */
  .number.pick {
    padding-block: 0;
    padding-left: 0;
    font: inherit;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .number.pick:hover {
    color: var(--color-brand-primary);
    text-decoration: underline;
  }

  /* Lines picked for a comment. */
  .line.picked {
    box-shadow: inset 3px 0 var(--color-brand-primary);
    background-image: linear-gradient(
      color-mix(in srgb, var(--color-brand-primary) var(--tint-hover), transparent),
      color-mix(in srgb, var(--color-brand-primary) var(--tint-hover), transparent)
    );
  }

  /* What stands below a line keeps to the visible width, also when the diff scrolls. */
  .below {
    position: sticky;
    left: 0;
    box-sizing: border-box;
    /* The scroller around the diff is the container: the box keeps to what is visible. */
    width: min(100cqw, 860px);
    padding: var(--space-6) var(--space-16) var(--space-8) 64px;
    font-family: var(--font-text, inherit);
    font-size: var(--font-size-md);
    line-height: 1.45;
    white-space: normal;
    background: var(--color-surface-panel);
    border-block: 1px solid var(--color-editor-line);
  }

  /* Unchanged lines folded into one row (spec 0027, D3). */
  .fold {
    display: block;
    width: 100%;
    padding: var(--space-2) var(--space-16) var(--space-2) 64px;
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-editor-comment);
    text-align: left;
    cursor: pointer;
    background: var(--color-editor-gutter);
    border: 0;
    border-block: 1px dashed var(--color-editor-line);
  }

  .fold:hover {
    color: var(--color-editor-function);
  }
</style>
