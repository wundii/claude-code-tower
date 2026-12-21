<script lang="ts">
  // One flap of a departure board. It is split in the middle: when its letter changes, the
  // upper half with the old letter falls forward, and the lower half of the new letter lands
  // on the old one. `column` lets a row turn one flap after the other.
  import { untrack } from 'svelte';

  let {
    letter,
    column = 0,
    next,
  }: {
    letter: string;
    column?: number;
    /**
     * The letter the flap turns to by itself as soon as something around it carries the class
     * `flaps-next`. No state changes for that: it also works while Svelte lets the board leave.
     */
    next?: string;
  } = $props();

  let previous = untrack(() => letter);
  /** The letter the flap turns away from, and how often it has turned. */
  let was = $state(previous);
  let turns = $state(0);

  $effect.pre(() => {
    if (letter === previous) return;
    was = previous;
    previous = letter;
    turns = untrack(() => turns) + 1;
  });
</script>

<span class="flap" style:--column={column}>
  <span class="half top"><b>{next ?? letter}</b></span>
  <span class="half bottom"><b>{letter}</b></span>
  {#if next !== undefined}
    <span class="half top falls waits"><b>{letter}</b></span>
    <span class="half bottom lands waits"><b>{next}</b></span>
  {:else if turns > 0}
    {#key turns}
      <span class="half bottom"><b>{was}</b></span>
      <span class="half top falls"><b>{was}</b></span>
      <span class="half bottom lands"><b>{letter}</b></span>
    {/key}
  {/if}
</span>

<style>
  .flap {
    position: relative;
    display: block;
    flex: none;
    width: 19px;
    height: 26px;
    font-family: var(--font-code);
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    line-height: 26px;
    text-align: center;
    white-space: pre;
    perspective: 104px;
  }

  .half {
    position: absolute;
    right: 0;
    left: 0;
    height: 13px;
    overflow: hidden;
    backface-visibility: hidden;
  }

  .half b {
    display: block;
    height: 26px;
    font-weight: inherit;
  }

  .top {
    top: 0;
    background: var(--color-surface-raised);
    border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  }

  /* The lower half lies a little in the shade: that is what parts the two. */
  .bottom {
    bottom: 0;
    background: var(--color-surface-panel);
    border-radius: 0 0 var(--radius-sm) var(--radius-sm);
  }

  .bottom b {
    margin-top: -13px;
  }

  /* A turn takes the time of `fast`, half of it for each half. */
  .falls {
    transform-origin: 50% 100%;
    animation: fall calc(var(--motion-fast) / 2) linear calc(var(--column) * 30ms) forwards;
  }

  .lands {
    transform: rotateX(90deg);
    transform-origin: 50% 0;
    animation: land calc(var(--motion-fast) / 2) var(--ease)
      calc(var(--motion-fast) / 2 + var(--column) * 30ms) forwards;
  }

  /* The turn to `next` is ready and waits for the class around it. */
  .waits {
    animation-play-state: paused;
  }

  :global(.flaps-next) .waits {
    animation-play-state: running;
  }

  @keyframes fall {
    to {
      transform: rotateX(-90deg);
    }
  }

  @keyframes land {
    to {
      transform: rotateX(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .falls {
      display: none;
    }

    .lands {
      transform: none;
      animation: none;
    }

    /* Nothing turns by itself: the letter it has stays. */
    .falls.waits {
      display: block;
      animation: none;
    }

    .lands.waits {
      display: none;
    }
  }
</style>
