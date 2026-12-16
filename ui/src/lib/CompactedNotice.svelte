<script lang="ts">
  // The notice in a conversation that Claude Code compacted it (spec 0003). What Claude Code
  // goes on with is long, so it is folded until the user wants to read it.
  import AnswerText from './AnswerText.svelte';
  import type { Translate } from './i18n';

  let { summary, t }: { summary?: string | null; t: Translate } = $props();

  let open = $state(false);
</script>

<div class="notice">
  <p role="status">{t('console.notice.compacted')}</p>
  {#if summary}
    <button type="button" aria-expanded={open} onclick={() => (open = !open)}>
      <span class="chevron" aria-hidden="true">›</span>
      {t('console.notice.compacted_summary')}
    </button>
    {#if open}
      <div class="summary"><AnswerText text={summary} streaming={false} {t} /></div>
    {/if}
  {/if}
</div>

<style>
  .notice {
    padding: 10px 14px;
    color: var(--color-text-muted);
    border: 1px dashed var(--color-surface-line-strong);
    border-radius: 6px;
  }

  p {
    margin: 0;
  }

  button {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 0;
    margin-top: 6px;
    font: inherit;
    color: var(--color-text-normal);
    cursor: pointer;
    background: transparent;
    border: 0;
  }

  button:hover {
    color: var(--color-text-strong);
  }

  .chevron {
    transition: transform 120ms;
  }

  [aria-expanded='true'] .chevron {
    transform: rotate(90deg);
  }

  .summary {
    max-height: 60vh;
    padding-top: 10px;
    margin-top: 10px;
    overflow-y: auto;
    color: var(--color-text-normal);
    border-top: 1px solid var(--color-surface-line);
  }
</style>
