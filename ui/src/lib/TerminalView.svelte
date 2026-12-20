<script lang="ts">
  // The real terminal of a session, in place of its console, with the way back to Tower.
  import type { Translate } from './i18n';
  import type { TerminalsState } from './terminals.svelte';

  let {
    terminals,
    sessionId,
    t,
  }: {
    terminals: TerminalsState;
    sessionId: string;
    t: Translate;
  } = $props();

  // The screen lives outside of this view, so it keeps what it shows while the user looks
  // at another session. Here it is put into the page and kept as large as its place.
  function show(host: HTMLElement) {
    const screen = terminals.screenOf(sessionId);
    host.append(screen.element);
    terminals.fit(sessionId);
    screen.focus();

    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => terminals.fit(sessionId));
    observer?.observe(host);

    return () => {
      observer?.disconnect();
      screen.element.remove();
    };
  }
</script>

<div class="terminal">
  <div class="bar">
    <span class="title">{t('terminal.title')}</span>
    <span class="hint">{t('terminal.hint')}</span>
    <button type="button" onclick={() => void terminals.close(sessionId)}>
      {t('terminal.back')}
    </button>
  </div>
  {#key sessionId}
    <div class="screen" {@attach show}></div>
  {/key}
</div>

<style>
  .terminal {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--color-editor-background);
  }

  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-16);
    padding: var(--space-8) var(--space-16) var(--space-8) var(--space-20);
    background: var(--color-surface-raised);
    border-bottom: 1px solid var(--color-surface-line-strong);
  }

  .title {
    flex: none;
    font-weight: var(--font-weight-bold);
    color: var(--color-brand-secondary-end);
  }

  .hint {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button {
    flex: none;
    padding: var(--space-6) var(--space-16);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
    border: 1px solid var(--color-brand-secondary);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  button:hover {
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-line), transparent);
  }

  .screen {
    flex: 1;
    min-height: 0;
    padding: var(--space-10) var(--space-6) var(--space-6) var(--space-16);
    overflow: hidden;
  }
</style>
