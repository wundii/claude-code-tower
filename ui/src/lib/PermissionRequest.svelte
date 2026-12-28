<script lang="ts">
  // A request of Claude Code for a permission (spec 0001, R1 to R3): what it wants to do,
  // and the two answers. Once decided, it stays in the conversation as one line.
  import type { Decision } from './bridge';
  import Button from './Button.svelte';
  import type { Translate } from './i18n';

  let {
    tool,
    summary,
    decision,
    t,
    place,
    onDecide,
  }: {
    tool: string;
    summary: string;
    decision: Decision;
    t: Translate;
    /** The place of the request in the conversation, for the search. */
    place?: number;
    onDecide: (allow: boolean) => void;
  } = $props();

  function decisionText(decided: Exclude<Decision, 'open'>): string {
    switch (decided) {
      case 'allowed':
        return t('console.permission.allowed');
      case 'denied':
        return t('console.permission.denied');
      case 'dropped':
        return t('console.request.dropped');
    }
  }
</script>

<div class="permission {decision}" data-entry={place}>
  <div class="what">
    <span class="title">{t('console.permission.title', { tool })}</span>
    {#if summary !== ''}
      <code>{summary}</code>
    {/if}
  </div>

  {#if decision === 'open'}
    <div class="answers">
      <Button variant="urgent" size="lg" onclick={() => onDecide(true)}>
        {t('console.permission.allow')}
      </Button>
      <Button size="lg" onclick={() => onDecide(false)}>
        {t('console.permission.deny')}
      </Button>
    </div>
  {:else}
    <span class="decided">{decisionText(decision)}</span>
  {/if}
</div>

<style>
  .permission {
    display: flex;
    align-items: center;
    gap: var(--space-16);
    max-width: var(--conversation-width);
    padding: var(--space-8) var(--space-12);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-md);
  }

  /* An open request is the loudest thing in the window: Claude waits for it. */
  .permission.open {
    position: relative;
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-16);
    margin-top: var(--space-6);
    padding: var(--space-20);
    border: 0;
    border-radius: var(--radius-lg);
    box-shadow: var(--ring) var(--color-brand-primary);
    animation: arrive var(--motion-medium) var(--ease) both;
  }

  /* Its glow breathes as a layer of its own: a changing shadow would be painted anew for every
     picture. */
  .permission.open::before {
    position: absolute;
    inset: 0;
    content: '';
    border-radius: inherit;
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent);
    opacity: var(--opacity-muted);
    animation: pulse var(--motion-breath) 300ms ease-in-out infinite;
    pointer-events: none;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  @keyframes pulse {
    50% {
      opacity: 1;
    }
  }

  .what {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    min-width: 0;
  }

  .open .what {
    gap: var(--space-16);
  }

  .title {
    color: var(--color-text-muted);
  }

  .open .title {
    font-size: var(--font-size-xl);
    font-style: italic;
    font-weight: var(--font-weight-display);
    color: var(--color-text-strong);
    text-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent);
  }

  code {
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .open code {
    padding: var(--space-12) var(--space-16);
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .answers {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-10);
  }

  .decided {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .allowed .decided {
    color: var(--color-signal-done);
  }

  .denied .decided {
    color: var(--color-feedback-error);
  }
</style>
