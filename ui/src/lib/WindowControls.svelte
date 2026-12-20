<script lang="ts">
  // The buttons a window's frame has: minimize, maximize, close. Tower draws them itself, so
  // the title bar has the colours of the theme.
  import type { Translate } from './i18n';

  let {
    t,
    onMinimize,
    onToggleMaximize,
    onClose,
  }: {
    t: Translate;
    onMinimize: () => void;
    onToggleMaximize: () => void;
    onClose: () => void;
  } = $props();
</script>

<div class="controls">
  <button
    type="button"
    title={t('window.minimize')}
    aria-label={t('window.minimize')}
    onclick={onMinimize}
  >
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M2 9.5h8" stroke="currentColor" stroke-width="1.4" />
    </svg>
  </button>
  <button
    type="button"
    title={t('window.maximize')}
    aria-label={t('window.maximize')}
    onclick={onToggleMaximize}
  >
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <rect x="2" y="2" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.4" />
    </svg>
  </button>
  <button
    type="button"
    class="close"
    title={t('window.close')}
    aria-label={t('window.close')}
    onclick={onClose}
  >
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.4" />
    </svg>
  </button>
</div>

<style>
  .controls {
    display: flex;
    gap: var(--space-2);
    margin-left: var(--space-4);
  }

  button {
    display: grid;
    place-items: center;
    width: 32px;
    height: 28px;
    padding: 0;
    color: var(--color-text-muted);
    background: none;
    border: 0;
    border-radius: var(--radius-md);
    cursor: pointer;
    transition:
      color var(--motion-fast) var(--ease),
      background var(--motion-fast) var(--ease);
  }

  button:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  button.close:hover {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent);
  }
</style>
