<script lang="ts">
  // A diff, drawn the same way wherever Tower shows one (spec 0019, G3 and G4): a row per
  // line with its numbers in the old and the new state, a row per section with its place.
  // What cannot be taken apart into rows stands there as text. Like a code block it has the
  // editor's colours ("One Dark"), each line coloured by the language of the file.
  import CodeBlock from './CodeBlock.svelte';
  import { diffLines, firstLines, type SectionPlace } from './diffLines';
  import { highlight } from './highlight';
  import type { Translate } from './i18n';
  import { placeOfSection, type LinePlace } from './linePlace';

  let {
    diff,
    language = '',
    most,
    onPlace,
    t,
  }: {
    diff: string;
    /** The language of the file, in the names code blocks use. Empty if not known. */
    language?: string;
    /** Only so many lines from the start are drawn. All if it is left out. */
    most?: number;
    /** Shows the file at the lines of a section. Without it a section only names them. */
    onPlace?: (place: LinePlace) => void;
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

{#if lines === null}
  <div class="raw"><CodeBlock code={diff} language="diff" {t} /></div>
{:else}
  <div class="diff syntax {language.toLowerCase()}">
    {#each rows as row, index (index)}
      {#if row.kind === 'section'}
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
      {:else}
        {@const html = highlight(row.text, language)}
        <div class="line {row.kind}">
          <span class="number">{row.kind === 'added' ? '' : row.oldLine}</span>
          <span class="number">{row.kind === 'removed' ? '' : row.newLine}</span>
          <span class="sign">{row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ''}</span>
          {#if html !== null}
            <!-- The HTML comes from highlight(), which escapes everything but its own spans. -->
            <!-- eslint-disable-next-line svelte/no-at-html-tags -->
            <span class="text">{@html html}</span>
          {:else}
            <span class="text">{row.text}</span>
          {/if}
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
