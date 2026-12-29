<script lang="ts">
  // The blocks of an answer: paragraphs, headings, lists, quotes, tables and code.
  import Checkbox from './Checkbox.svelte';
  import CodeBlock from './CodeBlock.svelte';
  import DiffBlock from './DiffBlock.svelte';
  import type { Translate } from './i18n';
  import MarkdownBlocks from './MarkdownBlocks.svelte';
  import MarkdownInline from './MarkdownInline.svelte';
  import MermaidDiagram from './MermaidDiagram.svelte';
  import type { Block } from './markdown';
  import { readSounds } from './soundBlock';
  import SoundBlock from './SoundBlock.svelte';
  import SvgDrawing from './SvgDrawing.svelte';

  let {
    blocks,
    t,
    streaming = false,
  }: {
    blocks: Block[];
    t: Translate;
    /** The last block is still being written. */
    streaming?: boolean;
  } = $props();
</script>

{#each blocks as block, index (index)}
  {@const writing = streaming && index === blocks.length - 1}
  {#if block.kind === 'paragraph'}
    <p>
      <MarkdownInline inline={block.inline} streaming={writing} />{#if writing}<span
          class="caret"
          aria-hidden="true"
        ></span>{/if}
    </p>
  {:else if block.kind === 'heading'}
    <div class="heading level-{block.level}" role="heading" aria-level={block.level}>
      <MarkdownInline inline={block.inline} streaming={writing} />
    </div>
  {:else if block.kind === 'code'}
    {#if block.document}
      <CodeBlock code={block.code} language={block.language} {t}>
        <MarkdownBlocks blocks={block.document} {t} streaming={writing} />
      </CodeBlock>
    {:else if block.language.toLowerCase() === 'mermaid' && block.code.trim() !== '' && !writing}
      <MermaidDiagram code={block.code} {t} />
    {:else if block.language.toLowerCase() === 'svg' && block.code.trim() !== '' && !writing}
      <SvgDrawing code={block.code} {t} />
    {:else if block.language.toLowerCase() === 'audio' && !writing && readSounds(block.code)}
      <SoundBlock code={block.code} {t} />
    {:else if ['diff', 'patch'].includes(block.language.toLowerCase()) && block.code !== ''}
      <CodeBlock code={block.code} language={block.language} flush {t}>
        <DiffBlock diff={block.code} {t} />
      </CodeBlock>
    {:else}
      <CodeBlock code={block.code} language={block.language} {t} />
    {/if}
  {:else if block.kind === 'list'}
    <svelte:element this={block.ordered ? 'ol' : 'ul'} start={block.ordered ? block.start : null}>
      {#each block.items as item, position (position)}
        <li class:task={item.checked !== null}>
          {#if item.checked !== null}
            <Checkbox checked={item.checked} disabled />
          {/if}
          <div class="item">
            <MarkdownBlocks
              blocks={item.blocks}
              {t}
              streaming={writing && position === block.items.length - 1}
            />
          </div>
        </li>
      {/each}
    </svelte:element>
  {:else if block.kind === 'quote'}
    <blockquote><MarkdownBlocks blocks={block.blocks} {t} streaming={writing} /></blockquote>
  {:else if block.kind === 'table'}
    <div class="scroller">
      <table>
        <thead>
          <tr>
            {#each block.header as cell, column (column)}
              <th style:text-align={block.alignments[column]}><MarkdownInline inline={cell} /></th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each block.rows as row, line (line)}
            <tr>
              {#each row as cell, column (column)}
                <td style:text-align={block.alignments[column]}>
                  <MarkdownInline inline={cell} />
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <hr />
  {/if}
{/each}

<style>
  p {
    margin: 0;
    white-space: pre-wrap;
  }

  .caret {
    display: inline-block;
    width: 8px;
    height: 1em;
    margin-left: var(--space-4);
    vertical-align: text-bottom;
    background: var(--color-signal-working);
    box-shadow: var(--glow-lg) var(--color-signal-working);
    animation: blink var(--motion-pulse) steps(1) infinite;
  }

  @keyframes blink {
    50% {
      opacity: 0;
    }
  }

  .heading {
    margin-top: var(--space-6);
    font-weight: var(--font-weight-bold);
    line-height: 1.3;
    color: var(--color-text-strong);
  }

  .level-1 {
    font-size: var(--font-size-2xl);
    font-style: italic;
    font-weight: var(--font-weight-display);
  }

  .level-2 {
    font-size: var(--font-size-xl);
  }

  .level-3 {
    font-size: var(--font-size-lg);
  }

  ul,
  ol {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    margin: 0;
    padding-left: var(--space-24);
  }

  li::marker {
    font-family: var(--font-code);
    font-size: 0.9em;
    color: var(--color-brand-primary);
  }

  li.task {
    display: flex;
    gap: var(--space-8);
    margin-left: -20px;
    list-style: none;
  }

  li.task > :global(.checkbox) {
    margin-top: var(--space-4);
  }

  /* The blocks of an entry, or of a quote, stand as close as the lines of a list. */
  .item,
  blockquote {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
  }

  blockquote {
    margin: 0;
    padding: var(--space-4) 0 var(--space-4) var(--space-16);
    color: var(--color-text-muted);
    border-left: 3px solid var(--color-brand-secondary);
  }

  /* A table may grow past the width of the answer, up to 85 % of the conversation, measured
     from the left. Beyond that it scrolls by itself instead of widening the console. */
  .scroller {
    width: max-content;
    min-width: 100%;
    max-width: 85cqw;
    overflow-x: auto;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  table {
    width: 100%;
    font-size: var(--font-size-lg);
    line-height: 1.45;
    border-collapse: collapse;
  }

  th,
  td {
    padding: var(--space-8) var(--space-16);
    text-align: left;
    vertical-align: top;
  }

  th {
    font-weight: var(--font-weight-strong);
    white-space: nowrap;
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
    border-bottom: 1px solid var(--color-brand-secondary);
  }

  td {
    border-top: 1px solid var(--color-surface-line);
  }

  tbody tr:first-child td {
    border-top: 0;
  }

  tbody tr:hover td {
    background: var(--color-surface-hover);
  }

  hr {
    width: 100%;
    height: 1px;
    margin: var(--space-4) 0;
    background: linear-gradient(
      90deg,
      var(--color-brand-primary),
      var(--color-brand-secondary-end),
      transparent
    );
    border: 0;
  }
</style>
