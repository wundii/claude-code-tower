<script lang="ts">
  // Three slanted sheets in Tower's colours that sweep through the place they lie in, from
  // beyond its left edge to beyond its right one. Halfway the first one covers all of it:
  // what stood there can go unseen, and behind the last sheet stands what comes next. The
  // place cuts them off (`overflow: hidden`). They are decoration.
  import { SHEET_GAP, SHEETS } from './start.svelte';

  let {
    sweeping = false,
  }: {
    /** The sheets are on their way. */
    sweeping?: boolean;
  } = $props();
</script>

<div class="sheets" class:sweeping style:--sheet-gap="{SHEET_GAP}ms" aria-hidden="true">
  <!-- eslint-disable-next-line @typescript-eslint/no-unused-vars -->
  {#each { length: SHEETS } as _, sheet (sheet)}
    <i style:--sheet={sheet}></i>
  {/each}
</div>

<style>
  .sheets {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  /* Each sheet is wider than its place and slanted like the wordmark. It waits beyond the
     left edge and leaves over the right one: 165 % of the place each way, counted in its own
     width. */
  i {
    position: absolute;
    top: -15%;
    bottom: -15%;
    left: -35%;
    width: 170%;
    background: var(--color-brand-primary);
    transform: translateX(-97%) skewX(-12deg);
  }

  i:nth-child(2) {
    background: var(--color-brand-primary-end);
  }

  i:nth-child(3) {
    background: var(--color-brand-highlight);
  }

  /* `sweeps` on something around them starts them as well: for a place that is already
     leaving and whose state no longer reaches them. */
  .sweeping i,
  :global(.sweeps) i {
    animation: sweep var(--motion-slow) ease-in-out calc(var(--sheet) * var(--sheet-gap)) forwards;
  }

  @keyframes sweep {
    to {
      transform: translateX(97%) skewX(-12deg);
    }
  }
</style>
