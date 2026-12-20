<script lang="ts" module>
  import { MOTION_SLOW } from './motion';
  /** The fact the board showed last, so the next board shows another one. */
  let lastFact = '';
</script>

<script lang="ts">
  // What stands behind a conversation nobody has written in yet (spec 0003, LD2): a small
  // departure board like the ones at an airport. Its destination flaps through four funny
  // places, other ones each time, and under it stands something worth knowing. With the first
  // message the flight departs: the status flaps over and the board lifts off. It is
  // decoration: pale, out of the way of the mouse, moved by transform and opacity.
  import { untrack } from 'svelte';
  import type { TransitionConfig } from 'svelte/transition';
  import type { Translate } from './i18n';

  let { t }: { t: Translate } = $props();

  /** How many destinations the board flaps through, and how many letters one has at most. */
  const GOALS = 4;
  const GOAL_LENGTH = 10;

  /** Some of the words in another order each time. */
  function pick(words: string[], count: number): string[] {
    const rest = [...words];
    const picked: string[] = [];
    while (picked.length < count && rest.length > 0) {
      picked.push(...rest.splice(Math.floor(Math.random() * rest.length), 1));
    }
    return picked;
  }

  /** The words one row flaps through, cut into letters and filled up to the same length. */
  function columns(words: string[], atLeast = 0): string[][] {
    const length = Math.max(atLeast, ...words.map((word) => word.length));
    const padded = words.map((word) => [...word.padEnd(length)]);
    return Array.from({ length }, (_, column) => padded.map((letters) => letters[column] ?? ' '));
  }

  // Picked once for this board: it does not change its mind while it stands there.
  const goals = untrack(() =>
    columns(pick(t('console.fresh.goals').split('|'), GOALS), GOAL_LENGTH),
  );
  const fact = untrack(() => {
    const facts = t('console.fresh.facts').split('|');
    const others = facts.filter((one) => one !== lastFact);
    return pick(others.length > 0 ? others : facts, 1)[0] ?? '';
  });
  lastFact = fact;

  const number = $derived(columns([t('console.fresh.number')]));
  const status = $derived(columns([t('console.fresh.boarding'), t('console.fresh.departed')]));

  /** The first message is there: the status flaps over to "departed", then the board lifts off. */
  function depart(node: HTMLElement): TransitionConfig {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return { duration: 0 };

    node.classList.add('departed');
    return {
      delay: 450,
      duration: MOTION_SLOW,
      css: (shown) => `opacity: ${shown}; transform: translateY(${(shown - 1) * 48}px)`,
    };
  }
</script>

{#snippet flaps(letters: string[][], rolling: boolean)}
  <span class="flaps">
    {#each letters as column, index (index)}
      <span class="flap">
        <span class="reel" class:rolling style:--column={index}>
          {#each column as letter, row (row)}
            <b>{letter}</b>
          {/each}
        </span>
      </span>
    {/each}
  </span>
{/snippet}

<div class="empty" out:depart>
  <div class="board" aria-hidden="true">
    <small>{t('console.fresh.flight')}</small>
    {@render flaps(number, false)}
    <small>{t('console.fresh.destination')}</small>
    {@render flaps(goals, true)}
    <small>{t('console.fresh.status')}</small>
    <span class="status">
      {@render flaps(status, false)}
      <i class="lamp"></i>
    </span>
  </div>
  <p><b>{t('console.fresh.title')}</b>{fact}</p>
</div>

<style>
  /* Behind the conversation, not in its flow: the first message takes its place at the top
     while the board is still on its way out. */
  .empty {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-16);
    pointer-events: none;
    user-select: none;
    opacity: 0;
    animation: appear var(--motion-medium) var(--ease) 250ms forwards;
  }

  @keyframes appear {
    to {
      opacity: 1;
    }
  }

  .board {
    display: grid;
    grid-template-columns: auto auto;
    gap: var(--space-8) var(--space-16);
    align-items: center;
    padding: var(--space-16) var(--space-16);
    background: color-mix(in srgb, var(--color-surface-panel) var(--tint-strong), transparent);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  small {
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .flaps {
    display: flex;
    gap: var(--space-2);
  }

  .flap {
    width: 19px;
    height: 26px;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-lg);
    line-height: 26px;
    color: var(--color-text-muted);
    text-align: center;
    white-space: pre;
    background: var(--color-surface-raised);
    border-radius: var(--radius-sm);
  }

  .reel {
    display: block;
    /* The status flaps over column by column when the flight departs. */
    transition: transform var(--motion-medium) var(--ease) calc(var(--column) * 30ms);
  }

  .reel b {
    display: block;
    height: 26px;
    font-weight: var(--font-weight-strong);
  }

  /* Four destinations, each stays a while. The change is a quick roll with a squeeze, like a
     flap, and it runs through the columns one after the other. */
  .reel.rolling {
    animation: roll 16s calc(var(--column) * 70ms) infinite;
  }

  @keyframes roll {
    0%,
    22% {
      transform: translateY(0);
    }

    23.5% {
      transform: translateY(-13px) scaleY(0.4);
    }

    25%,
    47% {
      transform: translateY(-26px);
    }

    48.5% {
      transform: translateY(-39px) scaleY(0.4);
    }

    50%,
    72% {
      transform: translateY(-52px);
    }

    73.5% {
      transform: translateY(-65px) scaleY(0.4);
    }

    75%,
    97% {
      transform: translateY(-78px);
    }

    98.5% {
      transform: translateY(-39px) scaleY(0.4);
    }

    100% {
      transform: translateY(0);
    }
  }

  .status {
    display: flex;
    align-items: center;
    gap: var(--space-8);
  }

  .empty:global(.departed) .status .reel {
    transform: translateY(-26px);
  }

  .lamp {
    width: 7px;
    height: 7px;
    background: color-mix(in srgb, var(--color-feedback-success) 45%, var(--color-text-faint));
    border-radius: var(--radius-full);
    animation: blink var(--motion-breath) ease-in-out infinite;
  }

  @keyframes blink {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  p {
    max-width: min(440px, 80%);
    margin: 0;
    font-size: var(--font-size-md);
    color: var(--color-text-faint);
    text-align: center;
  }

  p b {
    display: block;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .reel.rolling,
    .lamp {
      animation: none;
    }
  }
</style>
