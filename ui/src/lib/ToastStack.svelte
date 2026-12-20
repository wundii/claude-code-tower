<script lang="ts">
  // Draws the toasts in the window's lower right corner, the newest at the bottom.
  // A toast springs in from the side and slides out again; one that leaves by itself shows
  // how long it still stays.
  import { backOut } from 'svelte/easing';
  import { fly } from 'svelte/transition';
  import type { Translate } from './i18n';
  import { MOTION_MEDIUM, MOTION_SLOW, motionDuration } from './motion';
  import { TOAST_LIFETIME_MS } from './toasts.svelte';
  import type { ToastsState } from './toasts.svelte';

  let { toasts, t }: { toasts: ToastsState; t: Translate } = $props();
</script>

<div class="stack">
  {#each toasts.list as toast (toast.id)}
    <!-- An error interrupts a screen reader, the others wait their turn. -->
    <div
      class="toast {toast.kind}"
      role={toast.kind === 'error' ? 'alert' : 'status'}
      in:fly={{ x: 48, duration: motionDuration(MOTION_SLOW), easing: backOut }}
      out:fly={{ x: 48, duration: motionDuration(MOTION_MEDIUM) }}
    >
      <span class="dot" aria-hidden="true"></span>
      <span class="text">{toast.text}</span>

      {#if toast.action}
        {@const action = toast.action}
        <button
          class="action"
          type="button"
          onclick={() => {
            action.run();
            toasts.dismiss(toast.id);
          }}
        >
          {action.label}
        </button>
      {/if}

      <button
        class="close"
        type="button"
        title={t('toast.dismiss')}
        aria-label={t('toast.dismiss')}
        onclick={() => toasts.dismiss(toast.id)}
      >
        ×
      </button>

      {#if !toast.stays}
        <span class="remaining" aria-hidden="true" style:animation-duration="{TOAST_LIFETIME_MS}ms"
        ></span>
      {/if}
    </div>
  {/each}
</div>

<style>
  .stack {
    position: fixed;
    right: 18px;
    bottom: 50px;
    z-index: var(--layer-toast);
    display: flex;
    flex-direction: column;
    gap: var(--space-10);
    width: min(380px, calc(100vw - 36px));
    /* Clicks pass through the gaps between toasts. */
    pointer-events: none;
  }

  .toast {
    --accent: var(--color-feedback-info);

    position: relative;
    display: flex;
    align-items: flex-start;
    gap: var(--space-10);
    padding: var(--space-12) var(--space-10) var(--space-12) var(--space-16);
    overflow: hidden;
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    box-shadow:
      var(--shadow-menu),
      var(--glow-lg) color-mix(in srgb, var(--accent) var(--tint-selected), transparent);
    pointer-events: auto;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    margin-top: var(--space-8);
    border-radius: var(--radius-full);
    background: var(--accent);
    box-shadow: var(--glow-sm) var(--accent);
  }

  /* Runs out while the toast waits to leave. */
  .remaining {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    height: 2px;
    background: var(--accent);
    transform-origin: left;
    animation: drain linear both;
  }

  @keyframes drain {
    to {
      transform: scaleX(0);
    }
  }

  .toast.success {
    --accent: var(--color-feedback-success);
  }

  .toast.error {
    --accent: var(--color-feedback-error);
  }

  .text {
    flex: 1;
    padding-top: var(--space-2);
    overflow-wrap: anywhere;
  }

  button {
    flex: none;
    color: inherit;
    background: none;
    border: none;
    cursor: pointer;
  }

  .action {
    padding: var(--space-4) var(--space-10);
    font-weight: var(--font-weight-strong);
    border: 1px solid var(--accent);
    border-radius: var(--radius-md);
  }

  .action:hover {
    background: var(--color-surface-hover);
  }

  .close {
    width: 24px;
    height: 24px;
    font-size: var(--font-size-lg);
    line-height: 1;
    color: var(--color-text-muted);
    border-radius: var(--radius-md);
  }

  .close:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }
</style>
