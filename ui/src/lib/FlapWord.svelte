<script lang="ts">
  // A word on split flaps, a row of them side by side. It comes empty and is written once it
  // stands, so its flaps turn into place. The row gives the colour. It is decoration.
  import { onMount } from 'svelte';
  import SplitFlap from './SplitFlap.svelte';

  let {
    word,
    length,
    next,
    brand = false,
  }: {
    word: string;
    /** How many flaps the row has. A longer word is cut. */
    length: number;
    /** The word the row turns to as soon as something around it carries `flaps-next`. */
    next?: string;
    /** Tower's colours run through the row. */
    brand?: boolean;
  } = $props();

  let written = $state(false);
  onMount(() => {
    written = true;
  });

  function letters(text: string): string[] {
    return [...text.toLocaleUpperCase().padEnd(length)].slice(0, length);
  }

  const shown = $derived(letters(written ? word : ''));
  const then = $derived(next === undefined ? undefined : letters(next));

  function color(column: number): string | undefined {
    if (!brand) return undefined;
    const part = column / Math.max(1, length - 1);
    return part <= 0.6
      ? `color-mix(in srgb, var(--color-brand-primary), var(--color-brand-primary-end) ${Math.round((part / 0.6) * 100)}%)`
      : `color-mix(in srgb, var(--color-brand-primary-end), var(--color-brand-highlight) ${Math.round(((part - 0.6) / 0.4) * 100)}%)`;
  }
</script>

<span class="flaps" aria-hidden="true">
  {#each shown as letter, column (column)}
    <span style:color={color(column)}>
      <SplitFlap {letter} {column} next={written ? then?.[column] : undefined} />
    </span>
  {/each}
</span>

<style>
  /* A dark plate below: on a surface in the colour of a half, that half would be gone. */
  .flaps {
    display: flex;
    gap: var(--space-2);
    background: var(--color-surface-ink);
    border-radius: var(--radius-sm);
    outline: var(--space-2) solid var(--color-surface-ink);
  }
</style>
