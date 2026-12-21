<script lang="ts">
  // A chip that opens a small panel below it, e.g. to choose what a list is narrowed to. A
  // click beside the panel or Escape close it.
  import Button from './Button.svelte';
  import MenuPanel from './MenuPanel.svelte';
  import type { Snippet } from 'svelte';

  let {
    label,
    pressed = false,
    count,
    onOpen,
    children,
  }: {
    label: string;
    /** Something is chosen in the panel. */
    pressed?: boolean;
    /** How many are chosen: the number stands behind the word. */
    count?: number;
    onOpen?: () => void;
    /** The panel; it can close itself. */
    children: Snippet<[close: () => void]>;
  } = $props();

  /** How wide the panel is: it is flush with the right edge of the word where it would not fit. */
  const WIDTH = 290;

  let open = $state(false);
  /** The panel ends where the word ends, because it would leave the window to the right. */
  let atEnd = $state(false);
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
    if (!open) return;

    const left = button?.getBoundingClientRect().left ?? 0;
    atEnd = left + WIDTH > document.documentElement.clientWidth;
    onOpen?.();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;

    // Meant for the panel, not for the view it stands in.
    event.stopPropagation();
    close();
  }
</script>

<div class="anchor">
  <Button
    filter
    size="sm"
    aria-haspopup="dialog"
    class={{ set: pressed }}
    aria-expanded={open}
    bind:element={button}
    onclick={toggle}
  >
    {label}
    {#if count !== undefined && count > 0}<span class="chosen">{count}</span>{/if}
    <svg aria-hidden="true" width="8" height="5" viewBox="0 0 10 6">
      <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
    </svg>
  </Button>
  {#if open}
    <div class="backdrop" role="presentation" onclick={close}></div>
    <MenuPanel
      class={['popup', { end: atEnd }]}
      align={atEnd ? 'end' : 'start'}
      style="width: {WIDTH}px"
      roomy
      role="dialog"
      tabindex={-1}
      aria-label={label}
      bind:element={panel}
      onkeydown={onKeydown}
    >
      {@render children(close)}
    </MenuPanel>
  {/if}
</div>

<style>
  .anchor {
    position: relative;
    flex: none;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 4;
  }

  .anchor :global(.popup.end) {
    right: 0;
    left: auto;
  }

  /* Something is chosen: the word is bright and says how many. The line below it shows only
     while the menu is open and hangs from it. */
  .anchor :global(.set) {
    color: var(--color-text-strong);
  }

  .chosen {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-bold);
    color: var(--color-brand-primary);
  }

  .anchor :global(.popup) {
    position: absolute;
    /* Without a gap: the line below the word is the line of the menu. */
    top: calc(100% - 2px);
    left: 0;
    z-index: 5;
    max-height: 340px;
  }
</style>
