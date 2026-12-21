<script lang="ts" module>
  /** What a word in the status means: something to do, something that runs short, good to know. */
  export type BoardTone = 'action' | 'tight' | 'info';

  export interface BoardWord {
    word: string;
    tone: BoardTone;
  }
</script>

<script lang="ts">
  // A small departure board like the ones at an airport: the flight, a destination that flaps
  // through funny places, and a status. The status says "boarding", or it flaps through what
  // there is to report. It is decoration: hidden from screen readers, moved by its flaps only.
  import { onMount, untrack } from 'svelte';
  import type { Translate } from './i18n';
  import SplitFlap from './SplitFlap.svelte';

  let {
    t,
    news = [],
    width = 10,
    departs = false,
  }: {
    t: Translate;
    /** What the status flaps through. Without any it says "boarding". */
    news?: BoardWord[];
    /** How many flaps a row has. */
    width?: number;
    /** The status is ready to flap over to "departed" (see `next` of the flap). */
    departs?: boolean;
  } = $props();

  /** How many destinations the board flaps through, and how long each one and each news stays. */
  const GOALS = 4;
  const GOAL_FOR = 4000;
  const NEWS_FOR = 3000;

  /** Some of the words in another order each time. */
  function pick(words: string[], count: number): string[] {
    const rest = [...words];
    const picked: string[] = [];
    while (picked.length < count && rest.length > 0) {
      picked.push(...rest.splice(Math.floor(Math.random() * rest.length), 1));
    }
    return picked;
  }

  // Picked once for this board: it does not change its mind while it stands there.
  const goals = untrack(() => pick(t('console.fresh.goals').split('|'), GOALS));

  /** The rows are written once the board stands, so their flaps turn into place. */
  let written = $state(false);
  let goal = $state(0);
  let told = $state(0);

  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  onMount(() => {
    written = true;
    if (still) return;

    const turning = setInterval(() => (goal = (goal + 1) % goals.length), GOAL_FOR);
    return () => clearInterval(turning);
  });

  // More than one thing to report: the status tells one after the other.
  $effect(() => {
    if (news.length < 2 || still) return;

    const telling = setInterval(() => (told += 1), NEWS_FOR);
    return () => clearInterval(telling);
  });

  const current = $derived(news.length > 0 ? news[told % news.length] : undefined);

  function letters(word: string): string[] {
    return [...(written ? word : '')]
      .slice(0, width)
      .concat(Array(width).fill(' '))
      .slice(0, width);
  }

  /** The colour of a flap of the destination: Tower's colours run through the row. */
  function brand(column: number): string {
    const part = column / Math.max(1, width - 1);
    return part <= 0.6
      ? `color-mix(in srgb, var(--color-brand-primary), var(--color-brand-primary-end) ${Math.round((part / 0.6) * 100)}%)`
      : `color-mix(in srgb, var(--color-brand-primary-end), var(--color-brand-highlight) ${Math.round(((part - 0.6) / 0.4) * 100)}%)`;
  }

  const departed = $derived(letters(t('console.fresh.departed')));
</script>

<div class="board" aria-hidden="true">
  <small>{t('console.fresh.flight')}</small>
  <span class="flaps">
    {#each letters(t('console.fresh.number')) as letter, column (column)}
      <SplitFlap {letter} {column} />
    {/each}
  </span>
  <small>{t('console.fresh.destination')}</small>
  <span class="flaps goal">
    {#each letters(goals[goal] ?? '') as letter, column (column)}
      <span style:color={brand(column)}><SplitFlap {letter} {column} /></span>
    {/each}
  </span>
  <small>{t('console.fresh.status')}</small>
  <span class="status {current?.tone ?? 'calm'}">
    <span class="flaps">
      {#each letters(current?.word ?? t('console.fresh.boarding')) as letter, column (column)}
        <SplitFlap {letter} {column} next={departs && written ? departed[column] : undefined} />
      {/each}
    </span>
    <i class="lamp"></i>
  </span>
</div>

<style>
  /* The rim runs through Tower's colours, and the board glows a little. */
  .board {
    display: grid;
    grid-template-columns: auto auto;
    gap: var(--space-8) var(--space-16);
    align-items: center;
    padding: var(--space-16) var(--space-20) var(--space-20);
    background:
      linear-gradient(var(--color-surface-panel), var(--color-surface-panel)) padding-box,
      linear-gradient(
          90deg,
          var(--color-brand-primary),
          var(--color-brand-primary-end) 60%,
          var(--color-brand-highlight)
        )
        border-box;
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
  }

  small {
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-faint);
  }

  .flaps {
    display: flex;
    gap: var(--space-2);
    color: var(--color-text-muted);
  }

  .status {
    display: flex;
    gap: var(--space-8);
    align-items: center;
  }

  .status .flaps {
    color: inherit;
  }

  .calm {
    color: var(--color-signal-done);
  }

  .action {
    color: var(--color-signal-your-turn);
  }

  .tight {
    color: var(--color-signal-needs-you);
  }

  .info {
    color: var(--color-feedback-info);
  }

  .lamp {
    flex: none;
    width: 8px;
    height: 8px;
    background: currentcolor;
    border-radius: var(--radius-full);
    box-shadow: var(--glow-sm) currentcolor;
  }

  /* It pulses while there is something to report, and stands when all is well. */
  .status:not(.calm) .lamp {
    animation: blink var(--motion-pulse) ease-in-out infinite;
  }

  @keyframes blink {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .status .lamp {
      animation: none;
    }
  }
</style>
