<script lang="ts">
  // The notice in a conversation that Claude Code compacted it (spec 0003). What Claude Code
  // goes on with is long, so it is folded until the user wants to read it.
  import AnswerText from './AnswerText.svelte';
  import Button from './Button.svelte';
  import type { Translate } from './i18n';

  let { summary, t }: { summary?: string | null; t: Translate } = $props();

  let open = $state(false);
</script>

<div class="notice">
  <p role="status">{t('console.notice.compacted')}</p>
  {#if summary}
    <Button class="unfold" variant="quiet" aria-expanded={open} onclick={() => (open = !open)}>
      <span class="chevron" class:open aria-hidden="true">›</span>
      {t('console.notice.compacted_summary')}
    </Button>
    {#if open}
      <div class="summary"><AnswerText text={summary} streaming={false} {t} /></div>
    {/if}
  {/if}
</div>

<style>
  .notice {
    padding: var(--space-10) var(--space-16);
    color: var(--color-text-muted);
    border: 1px dashed var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  p {
    margin: 0;
  }

  /* Drawn back by its own padding, so its words stand under the words above. */
  .notice :global(.unfold) {
    margin: var(--space-6) 0 0 calc(-1 * var(--space-12));
  }

  .chevron {
    transition: transform var(--motion-fast) var(--ease);
  }

  .chevron.open {
    transform: rotate(90deg);
  }

  .summary {
    max-height: 60vh;
    padding-top: var(--space-10);
    margin-top: var(--space-10);
    overflow-y: auto;
    color: var(--color-text-normal);
    border-top: 1px solid var(--color-surface-line);
  }
</style>
