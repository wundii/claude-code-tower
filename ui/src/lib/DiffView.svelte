<script lang="ts">
  // A diff, drawn the same way wherever Tower shows one (spec 0019, G3 and G4): a row per
  // line with its numbers in the old and the new state, a row per section with its place.
  // What cannot be taken apart into rows stands there as text. Like a code block it has the
  // editor's colours ("One Dark"), each line coloured by the language of the file.
  import CodeBlock from './CodeBlock.svelte';
  import { diffLines, firstLines, splitRows, type DiffRow, type SectionPlace } from './diffLines';
  import { highlight } from './highlight';
  import type { Translate } from './i18n';
  import { placeOfSection, type LinePlace } from './linePlace';

  let {
    diff,
    language = '',
    most,
    onPlace,
    split = false,
    t,
  }: {
    diff: string;
    /** The language of the file, in the names code blocks use. Empty if not known. */
    language?: string;
    /** Only so many lines from the start are drawn. All if it is left out. */
    most?: number;
    /** Shows the file at the lines of a section. Without it a section only names them. */
    onPlace?: (place: LinePlace) => void;
    /** The old state on the left and the new one on the right, instead of line below line. */
    split?: boolean;
    t: Translate;
  } = $props();

  const lines = $derived(diffLines(diff));
  const rows = $derived(lines === null ? [] : firstLines(lines.rows, most));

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

{#snippet content(kind: DiffRow['kind'], text: string)}
  {@const html = highlight(text, language)}
  <span class="sign">{kind === 'added' ? '+' : kind === 'removed' ? '−' : ''}</span>
  {#if html !== null}
    <!-- The HTML comes from highlight(), which escapes everything but its own spans. -->
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    <span class="text">{@html html}</span>
  {:else}
    <span class="text">{text}</span>
  {/if}
{/snippet}

{#snippet half(row: DiffRow | null, side: 'old' | 'new')}
  {#if row === null || row.kind === 'section'}
    <div class="line nothing"></div>
  {:else}
    <div class="line {row.kind}">
      <span class="number">
        {side === 'old' && row.kind !== 'added'
          ? row.oldLine
          : row.kind !== 'removed'
            ? row.newLine
            : ''}
      </span>
      {@render content(row.kind, row.text)}
    </div>
  {/if}
{/snippet}

{#if lines === null}
  <div class="raw"><CodeBlock code={diff} language="diff" {t} /></div>
{:else if split}
  <div class="diff split syntax {language.toLowerCase()}">
    {#each splitRows(rows) as { row, index }, at (at)}
      {#if row.kind === 'section'}
        {@render section(row, index)}
      {:else}
        <div class="pair">
          {@render half(row.left, 'old')}
          {@render half(row.right, 'new')}
        </div>
      {/if}
    {/each}
  </div>
{:else}
  <div class="diff syntax {language.toLowerCase()}">
    {#each rows as row, index (index)}
      {#if row.kind === 'section'}
        {@render section(row, index)}
      {:else}
        <div class="line {row.kind}">
          <span class="number">{row.kind === 'added' ? '' : row.oldLine}</span>
          <span class="number">{row.kind === 'removed' ? '' : row.newLine}</span>
          {@render content(row.kind, row.text)}
        </div>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .raw {
    padding: 12px;
  }

  /* heightOf() in diffLines.ts knows how high this draws its rows. */
  .diff {
    width: max-content;
    min-width: 100%;
    padding: 0 0 8px;
    font-family: var(--font-code);
    font-size: 12.5px;
    line-height: 20px;
    background: var(--color-editor-background);
  }

  .line {
    display: flex;
  }

  .number {
    flex: none;
    width: 44px;
    padding-right: 10px;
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
    padding-right: 24px;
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
    padding-right: 10px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .nothing {
    background: color-mix(in srgb, var(--color-editor-gutter) 70%, transparent);
  }

  /* As in an editor: the line is tinted, its code keeps the colours of its language. */
  .added {
    background: color-mix(in srgb, var(--color-editor-string) 14%, transparent);
    box-shadow: inset 3px 0 var(--color-editor-string);
  }

  .added .sign,
  .added .number {
    color: var(--color-editor-string);
  }

  .removed {
    background: color-mix(in srgb, var(--color-editor-variable) 14%, transparent);
    box-shadow: inset 3px 0 var(--color-editor-variable);
  }

  .removed .sign,
  .removed .number {
    color: var(--color-editor-variable);
  }

  .section {
    display: flex;
    gap: 10px;
    align-items: center;
    margin: 6px 0;
    padding: 3px 16px;
    font-size: 11.5px;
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
</style>
