<script lang="ts">
  // A diff, drawn the same way wherever Tower shows one (spec 0019, G3 and G4): a row per
  // line with its numbers in the old and the new state, a row per section with its place.
  // What cannot be taken apart into rows stands there as text.
  import CodeBlock from './CodeBlock.svelte';
  import { diffLines } from './diffLines';
  import type { Translate } from './i18n';

  let { diff, t }: { diff: string; t: Translate } = $props();

  const lines = $derived(diffLines(diff));
</script>

{#if lines === null}
  <div class="raw"><CodeBlock code={diff} language="diff" {t} /></div>
{:else}
  <div class="diff">
    {#each lines.rows as row, index (index)}
      {#if row.kind === 'section'}
        <div class="section">
          <span class="place">{t('diff.line', { line: `${row.line}` })}</span>
          <span class="context">{row.context}</span>
        </div>
      {:else}
        <div class="line {row.kind}">
          <span class="number">{row.kind === 'added' ? '' : row.oldLine}</span>
          <span class="number">{row.kind === 'removed' ? '' : row.newLine}</span>
          <span class="sign">{row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ''}</span>
          <span class="text">{row.text}</span>
        </div>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .raw {
    padding: 12px;
  }

  .diff {
    width: max-content;
    min-width: 100%;
    padding: 8px 0;
    font-family: var(--font-code);
    font-size: 12.5px;
    line-height: 20px;
  }

  .line {
    display: flex;
  }

  .number {
    flex: none;
    width: 44px;
    padding-right: 10px;
    color: var(--color-text-faint);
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
    color: var(--color-text-normal);
    white-space: pre;
  }

  .added {
    background: color-mix(in srgb, var(--color-feedback-success) 9%, transparent);
    box-shadow: inset 3px 0 var(--color-feedback-success);
  }

  .added .sign,
  .added .text {
    color: var(--color-feedback-success);
  }

  .removed {
    background: color-mix(in srgb, var(--color-feedback-error) 9%, transparent);
    box-shadow: inset 3px 0 var(--color-feedback-error);
  }

  .removed .sign,
  .removed .text {
    color: var(--color-feedback-error);
  }

  .section {
    display: flex;
    gap: 10px;
    align-items: center;
    margin: 6px 0;
    padding: 3px 16px;
    font-size: 11.5px;
    color: var(--color-text-muted);
    background: color-mix(in srgb, var(--color-brand-secondary) 10%, transparent);
    border-block: 1px solid var(--color-surface-line);
  }

  .section:first-child {
    margin-top: 0;
  }

  .place {
    flex: none;
    color: var(--color-brand-secondary-end);
  }

  .context {
    white-space: pre;
  }
</style>
