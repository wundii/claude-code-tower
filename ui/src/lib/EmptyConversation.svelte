<script lang="ts">
  // What stands behind a conversation nobody has written in yet (spec 0003, LD2): a boarding
  // pass with what the session starts with, and under it something worth knowing. With the
  // first message the flight departs: the status flaps over and the stub is torn off. It is
  // decoration: out of the way of the mouse, moved by transform and opacity.
  import type { ComponentProps } from 'svelte';
  import type { TransitionConfig } from 'svelte/transition';
  import BoardingPass from './BoardingPass.svelte';
  import ColourSheets from './ColourSheets.svelte';
  import FunFact from './FunFact.svelte';
  import type { Translate } from './i18n';
  import { MOTION_SLOW } from './motion';
  import { SHEET_GAP, SHEETS } from './start.svelte';

  let {
    t,
    pass,
  }: {
    t: Translate;
    /** What the boarding pass of the session says. */
    pass: Omit<ComponentProps<typeof BoardingPass>, 't'>;
  } = $props();

  /** How long the status and the stub have before the sheets come. */
  const DEPARTED_FOR = 550;

  /**
   * The first message is there: the status flaps over to "departed", then the sheets of the
   * start sweep through the conversation. The pass goes behind the first one, and behind the
   * last one stands the conversation.
   */
  function depart(node: HTMLElement): TransitionConfig {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return { duration: 0 };

    node.classList.add('flaps-next');
    setTimeout(() => node.classList.add('sweeps'), DEPARTED_FOR);
    return { duration: DEPARTED_FOR + MOTION_SLOW + (SHEETS - 1) * SHEET_GAP };
  }
</script>

<div class="empty" out:depart>
  <div class="ground"></div>
  <div class="stage">
    <BoardingPass {t} {...pass} />
    <FunFact {t} />
  </div>
  <ColourSheets />
</div>

<style>
  /* Behind the conversation, not in its flow. While it leaves it lies above the first
     message, and the sheets are cut off at its edges. */
  .empty {
    position: absolute;
    inset: 0;
    overflow: hidden;
    container-type: inline-size;
    pointer-events: none;
    user-select: none;
    opacity: 0;
    animation: appear var(--motion-medium) var(--ease) 250ms forwards;
  }

  .empty:global(.flaps-next) {
    z-index: 1;
  }

  /* The ground of the conversation: it hides the first message until the sheets bring it. */
  .ground {
    position: absolute;
    inset: 0;
    background: var(--color-surface-ink);
    opacity: 0;
  }

  .empty:global(.flaps-next) .ground {
    opacity: 1;
  }

  .stage {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-24);
    padding: 0 var(--space-24);
  }

  /* Pass and ground go the moment the first sheet covers the conversation: halfway. */
  .empty:global(.sweeps) .ground,
  .empty:global(.sweeps) .stage {
    opacity: 0;
    transition: opacity 0s linear calc(var(--motion-slow) / 2);
  }

  @keyframes appear {
    to {
      opacity: 1;
    }
  }
</style>
