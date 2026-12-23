<script lang="ts">
  // A cell of a board: a word on flaps, as wide as its column, and for a screen reader the
  // word itself. As a caption it only is the name of the column, in the same width.
  import type { FlightTone } from './departures';
  import FlapWord from './FlapWord.svelte';

  let {
    text,
    length,
    tone,
    caption = false,
    title,
    class: place,
  }: {
    text: string;
    /** How many flaps the column has. */
    length: number;
    /** What the word means, and with that its colour. */
    tone?: FlightTone | 'boarding' | 'review';
    caption?: boolean;
    title?: string;
    class?: string;
  } = $props();
</script>

<span class={['cell', tone, place]} style:--flaps={length} {title}>
  {#if caption}
    {text}
  {:else}
    <span class="spoken">{text}</span>
    <FlapWord word={text} {length} />
  {/if}
</span>

<style>
  /* As wide as its flaps: 19 pixels each and the gaps between them. */
  .cell {
    flex: none;
    width: calc(var(--flaps) * (19px + var(--space-2)) - var(--space-2));
  }

  .resting {
    color: var(--color-text-faint);
  }

  .yourTurn {
    color: var(--color-signal-your-turn);
  }

  .needsYou,
  .tight {
    color: var(--color-signal-needs-you);
  }

  .working {
    color: var(--color-signal-working);
  }

  .background,
  .inTerminal {
    color: var(--color-signal-background);
  }

  .boarding,
  .review {
    color: var(--color-signal-done);
  }

  /* For a screen reader: the flaps say nothing to it. */
  .spoken {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
