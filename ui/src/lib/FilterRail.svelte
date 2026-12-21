<script lang="ts">
  // One of several: the words of a choice stand on a rail they share, and a line of pink glides
  // to the one that is chosen. The words are `Button filter` with `pressed`, or with `role="radio"`
  // and `aria-checked`; the rail only draws what holds them together.
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    children: Snippet;
  }

  let { children, class: place, ...rest }: Props = $props();

  let rail = $state<HTMLDivElement>();
  /** Where the chosen word stands on the rail, `null` while none is chosen. */
  let line = $state<{ left: number; width: number } | null>(null);

  const CHOSEN = '[aria-pressed="true"], [aria-checked="true"]';

  function measure() {
    const chosen = rail?.querySelector<HTMLElement>(CHOSEN);
    line = chosen ? { left: chosen.offsetLeft, width: chosen.offsetWidth } : null;
  }

  // The words are not the rail's own: it watches which of them is chosen and how wide they are.
  $effect(() => {
    if (!rail) return;

    measure();
    const changes = new MutationObserver(measure);
    changes.observe(rail, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-pressed', 'aria-checked'],
    });
    const sizes = new ResizeObserver(measure);
    sizes.observe(rail);

    return () => {
      changes.disconnect();
      sizes.disconnect();
    };
  });
</script>

<div class={['rail', place]} role="group" bind:this={rail} {...rest}>
  {@render children()}
  {#if line}
    <span
      class="line"
      aria-hidden="true"
      style:transform="translateX({line.left}px)"
      style:width="{line.width}px"
    ></span>
  {/if}
</div>

<style>
  .rail {
    position: relative;
    display: flex;
    flex: none;
    border-bottom: 2px solid transparent;
  }

  /* The words have no line of their own here: the rail has the one line. */
  .rail :global(.button.filter),
  .rail :global(.button.filter:hover:not(:disabled)) {
    padding: 0 var(--space-8);
    border-bottom: 0;
  }

  .rail :global(.button.filter::after) {
    display: none;
  }

  .rail :global([aria-checked='true']) {
    color: var(--color-text-strong);
  }

  .line {
    position: absolute;
    bottom: -4px;
    left: 0;
    height: 2px;
    background: var(--color-brand-primary);
    transition:
      transform var(--motion-medium) var(--ease),
      width var(--motion-medium) var(--ease);
    pointer-events: none;
  }
</style>
