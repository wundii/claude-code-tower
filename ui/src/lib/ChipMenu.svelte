<script lang="ts">
  // A small labelled button that opens a list of choices above it. A click next to the
  // list, Escape or a choice close it.
  import type { Snippet } from 'svelte';

  let {
    label,
    choices,
    onPick,
    nameOf = (choice) => choice,
    children,
  }: {
    /** What a screen reader says the button does. */
    label: string;
    choices: string[];
    onPick: (choice: string) => void;
    /** What a choice is called in the list. Without it the choice stands there as it is. */
    nameOf?: (choice: string) => string;
    /** What stands on the button. */
    children: Snippet;
  } = $props();

  let open = $state(false);

  function pick(choice: string) {
    open = false;
    onPick(choice);
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (open && event.key === 'Escape') open = false;
  }}
/>

<span class="chip-menu">
  <button
    type="button"
    class="chip"
    class:open
    aria-label={label}
    aria-haspopup="menu"
    aria-expanded={open}
    onclick={() => (open = !open)}
  >
    {@render children()}
  </button>
  {#if open}
    <button
      type="button"
      class="backdrop"
      tabindex="-1"
      aria-hidden="true"
      onclick={() => (open = false)}
    ></button>
    <div class="menu" role="menu">
      {#each choices as choice (choice)}
        <button type="button" role="menuitem" onclick={() => pick(choice)}>{nameOf(choice)}</button>
      {/each}
    </div>
  {/if}
</span>

<style>
  .chip-menu {
    position: relative;
    display: inline-flex;
  }

  button {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .chip {
    padding: 1px var(--space-8);
    color: var(--color-brand-secondary-end);
    border: 1px solid
      color-mix(in srgb, var(--color-brand-secondary-end) var(--tint-selected), transparent);
    border-radius: var(--radius-full);
    transition:
      background-color 150ms,
      border-color 150ms;
  }

  .chip:hover,
  .chip.open {
    background: color-mix(in srgb, var(--color-brand-secondary-end) var(--tint-soft), transparent);
    border-color: var(--color-brand-secondary-end);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 4;
    cursor: default;
  }

  .menu {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 0;
    z-index: 5;
    display: flex;
    flex-direction: column;
    min-width: 120px;
    padding: var(--space-4);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    box-shadow: 0 -8px 24px
      color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent);
  }

  .menu button {
    padding: var(--space-6) var(--space-10);
    text-align: left;
    white-space: nowrap;
    color: var(--color-text-normal);
    border-radius: var(--radius-md);
  }

  .menu button:hover,
  .menu button:focus-visible {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }
</style>
