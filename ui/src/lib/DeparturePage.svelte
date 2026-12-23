<script lang="ts">
  // A page behind which a session opens: the start page and the overview of a project. It
  // fills its place and lies over the session until the sheets of the start sweep it away.
  // That only happens when the user boards a flight on it; every other way out is at once.
  import type { Snippet } from 'svelte';
  import type { TransitionConfig } from 'svelte/transition';
  import ColourSheets from './ColourSheets.svelte';
  import { MOTION_SLOW, motionDuration } from './motion';
  import { SHEET_GAP, SHEETS } from './start.svelte';

  let {
    boarding,
    children,
    class: place,
  }: {
    /** A flight is boarded. It has to be drawn before the page leaves. */
    boarding: boolean;
    children: Snippet;
    class?: string;
  } = $props();

  /** How long the status has to flap over to "boarding" before the sheets come. */
  const BOARDING_FOR = 450;

  function depart(node: HTMLElement): TransitionConfig {
    const duration = motionDuration(MOTION_SLOW + (SHEETS - 1) * SHEET_GAP);
    if (!boarding || duration === 0) return { duration: 0 };

    node.classList.add('boards');
    setTimeout(() => node.classList.add('sweeps'), BOARDING_FOR);
    return { duration: BOARDING_FOR + duration };
  }
</script>

<div class={['departure-page', place]} out:depart>
  <div class="scroll">
    <div class="content">{@render children()}</div>
  </div>
  <ColourSheets />
</div>

<style>
  .departure-page {
    position: absolute;
    inset: 0;
    z-index: var(--layer-panel);
    overflow: hidden;
    container-type: inline-size;
  }

  .departure-page:global(.boards) {
    pointer-events: none;
  }

  .scroll {
    height: 100%;
    overflow-y: auto;
    background: var(--color-surface-ink);
  }

  /* The page goes the moment the first sheet covers it: halfway. */
  .departure-page:global(.sweeps) .scroll {
    opacity: 0;
    transition: opacity 0s linear calc(var(--motion-slow) / 2);
  }

  .content {
    display: flex;
    flex-direction: column;
    gap: var(--space-24);
    box-sizing: border-box;
    max-width: 1080px;
    min-height: 100%;
    padding: var(--space-32);
    margin: 0 auto;
  }
</style>
