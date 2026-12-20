<script lang="ts">
  // A chip that opens a small panel below it, e.g. to choose what a list is narrowed to. A
  // click beside the panel or Escape close it.
  import type { Snippet } from 'svelte';
  import { MOTION_MEDIUM, pop } from './motion';

  let {
    label,
    pressed = false,
    onOpen,
    children,
  }: {
    label: string;
    /** Something is chosen in the panel. */
    pressed?: boolean;
    onOpen?: () => void;
    /** The panel; it can close itself. */
    children: Snippet<[close: () => void]>;
  } = $props();

  let open = $state(false);
  let button = $state<HTMLButtonElement>();
  let panel = $state<HTMLDivElement>();

  $effect(() => {
    if (open) panel?.querySelector<HTMLElement>('input, button')?.focus();
  });

  function close() {
    open = false;
    button?.focus();
  }

  function toggle() {
    open = !open;
    if (open) onOpen?.();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;

    // Meant for the panel, not for the view it stands in.
    event.stopPropagation();
    close();
  }
</script>

<div class="anchor">
  <button
    type="button"
    class="view-chip"
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-pressed={pressed}
    bind:this={button}
    onclick={toggle}
  >
    {label}
    <svg aria-hidden="true" width="8" height="5" viewBox="0 0 10 6">
      <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
    </svg>
  </button>
  {#if open}
    <div class="backdrop" role="presentation" onclick={close}></div>
    <div
      class="panel"
      role="dialog"
      tabindex="-1"
      aria-label={label}
      bind:this={panel}
      onkeydown={onKeydown}
      transition:pop={{ duration: MOTION_MEDIUM }}
    >
      {@render children(close)}
    </div>
  {/if}
</div>

<style>
  .anchor {
    position: relative;
    flex: none;
  }

  svg {
    margin-left: var(--space-4);
    vertical-align: middle;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 4;
  }

  .panel {
    position: absolute;
    top: 30px;
    left: 0;
    z-index: 5;
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    width: 290px;
    max-height: 340px;
    padding: var(--space-8);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    transform-origin: top left;
    box-shadow:
      var(--ring) color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent),
      var(--shadow-menu);
  }
</style>
