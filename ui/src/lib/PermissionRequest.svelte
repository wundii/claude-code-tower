<script lang="ts">
  // A request of Claude Code for a permission (spec 0001, R1 to R3): what it wants to do,
  // and the two answers. Once decided, it stays in the conversation as one line.
  import type { Decision } from './bridge';
  import type { Translate } from './i18n';

  let {
    tool,
    summary,
    decision,
    t,
    onDecide,
  }: {
    tool: string;
    summary: string;
    decision: Decision;
    t: Translate;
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

<div class="permission {decision}">
  <div class="what">
    <span class="title">{t('console.permission.title', { tool })}</span>
    {#if summary !== ''}
      <code>{summary}</code>
    {/if}
  </div>

  {#if decision === 'open'}
    <div class="answers">
      <button class="allow" type="button" onclick={() => onDecide(true)}>
        {t('console.permission.allow')}
      </button>
      <button type="button" onclick={() => onDecide(false)}>
        {t('console.permission.deny')}
      </button>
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
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-16);
    margin-top: var(--space-6);
    padding: var(--space-20);
    border: 0;
    border-radius: var(--radius-lg);
    box-shadow:
      0 0 0 1.5px var(--color-brand-primary),
      0 0 18px color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent),
      inset 0 0 16px color-mix(in srgb, var(--color-brand-primary) var(--tint-soft), transparent);
    animation:
      arrive 300ms ease-out both,
      pulse 2600ms 300ms ease-in-out infinite;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  @keyframes pulse {
    50% {
      box-shadow:
        0 0 0 1.5px var(--color-brand-primary),
        0 0 34px color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent),
        inset 0 0 26px
          color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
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
    text-shadow: 0 0 14px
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

  button {
    min-height: 44px;
    padding: 0 var(--space-24);
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    background: none;
    border: 1.5px solid var(--color-signal-working);
    border-radius: var(--radius-lg);
    box-shadow:
      0 0 14px color-mix(in srgb, var(--color-signal-working) var(--tint-line), transparent),
      inset 0 0 10px color-mix(in srgb, var(--color-signal-working) var(--tint-soft), transparent);
    cursor: pointer;
  }

  button.allow {
    font-weight: var(--font-weight-bold);
    color: var(--color-surface-ink);
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border: 0;
    box-shadow: 0 0 20px
      color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent);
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
