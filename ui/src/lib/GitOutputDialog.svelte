<script lang="ts">
  // What Git said when something failed (spec 0021, R1).
  import type { Translate } from './i18n';

  let { output, t, onClose }: { output: string; t: Translate; onClose: () => void } = $props();

  let closeButton = $state<HTMLButtonElement>();

  $effect(() => closeButton?.focus());
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') onClose();
  }}
/>

<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}
>
  <div class="dialog" role="dialog" aria-modal="true" aria-label={t('git_log.remote.output')}>
    <h2>{t('git_log.remote.output')}</h2>
    <pre>{output}</pre>
    <button type="button" class="view-button" bind:this={closeButton} onclick={onClose}>
      {t('dialog.close')}
    </button>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--color-surface-ink) 70%, transparent);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(760px, calc(100vw - 48px));
    max-height: min(560px, calc(100vh - 48px));
    padding: 18px 20px;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    box-shadow: 0 24px 60px rgb(0 0 0 / 60%);
  }

  h2 {
    margin: 0;
    font-size: 16px;
    color: var(--color-text-strong);
  }

  pre {
    min-height: 0;
    margin: 0;
    padding: 12px;
    overflow: auto;
    font-family: var(--font-code);
    font-size: 12px;
    color: var(--color-editor-text);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: var(--color-editor-background);
    border-radius: 8px;
    user-select: text;
  }

  .view-button {
    align-self: flex-end;
  }
</style>
