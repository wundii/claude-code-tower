<script lang="ts">
  // A small labelled button that opens a list of choices above it. A click next to the
  // list, Escape or a choice close it.
  import type { Snippet } from 'svelte';
  import Button from './Button.svelte';
  import MenuItem from './MenuItem.svelte';
  import MenuPanel from './MenuPanel.svelte';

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
  <Button
    variant="soft"
    size="sm"
    tone="info"
    aria-label={label}
    aria-haspopup="menu"
    aria-expanded={open}
    data-opens="up"
    onclick={() => (open = !open)}
  >
    {@render children()}
  </Button>
  {#if open}
    <button
      type="button"
      class="backdrop"
      tabindex="-1"
      aria-hidden="true"
      onclick={() => (open = false)}
    ></button>
    <MenuPanel class="menu" from="bottom" role="menu">
      {#each choices as choice (choice)}
        <MenuItem role="menuitem" onclick={() => pick(choice)}>{nameOf(choice)}</MenuItem>
      {/each}
    </MenuPanel>
  {/if}
</span>

<style>
  .chip-menu {
    position: relative;
    display: inline-flex;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 4;
    cursor: default;
    background: none;
    border: 0;
  }

  .chip-menu :global(.menu) {
    position: absolute;
    /* Without a gap: the line of the button is the line of the menu. */
    bottom: calc(100% - 2px);
    left: 0;
    z-index: 5;
    min-width: 120px;
  }
</style>
