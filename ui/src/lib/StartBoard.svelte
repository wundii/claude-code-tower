<script lang="ts">
  // What the window shows while Tower starts: a departure board like the one behind an empty
  // conversation, large. Each row is something Tower reads and flaps over to "ready" when it
  // is there. Then the head says the start is cleared, and three slanted sheets in Tower's
  // colours sweep through the window; behind the last one stands the finished window.
  // It is decoration and lies above everything.
  import { onMount } from 'svelte';
  import type { TextKey } from './bridge';
  import type { Translate } from './i18n';
  import SplitFlap from './SplitFlap.svelte';
  import { SHEET_GAP, SHEETS, START_PARTS, type StartPart, type StartState } from './start.svelte';

  let { t, start }: { t: Translate; start: StartState } = $props();

  const NAMES: Record<StartPart, TextKey> = {
    projects: 'start.projects',
    sessions: 'start.sessions',
    limits: 'start.limits',
    conflicts: 'start.conflicts',
    favorites: 'start.favorites',
  };
  /** How far one row is written behind the one above it, in milliseconds. */
  const ROW_GAP = 60;

  /** The faces of the board are there, so it does not show in another one first. */
  let shown = $state(false);
  /** How many rows have their words. The board comes empty and writes them one by one. */
  let written = $state(0);

  onMount(() => {
    let writing: ReturnType<typeof setInterval> | undefined;
    let gone = false;
    const faces = document.fonts?.load
      ? Promise.all([
          document.fonts.load('600 15px "Fira Code"'),
          document.fonts.load('italic 800 22px "Fira Sans"'),
        ])
      : Promise.resolve();

    void faces
      .catch(() => undefined)
      .then(() => {
        if (gone) return;
        shown = true;
        writing = setInterval(() => {
          written += 1;
          if (written > START_PARTS.length) clearInterval(writing);
        }, ROW_GAP);
      });

    return () => {
      gone = true;
      clearInterval(writing);
    };
  });

  /** A word cut into the letters of its flaps, filled up to their number. */
  function letters(word: string, length: number): string[] {
    return [...word.padEnd(length)];
  }

  function longest(...words: string[]): number {
    return Math.max(...words.map((word) => word.length));
  }

  // The flights count on from the one of the empty conversation: "TWR 101", "TWR 102", …
  const airline = $derived(t('console.fresh.number').split(' ')[0] ?? '');
  const flight = (row: number) => `${airline} ${101 + row}`;

  const loading = $derived(t('start.loading'));
  const ready = $derived(t('start.ready'));
  const boarding = $derived(t('console.fresh.boarding'));
  const cleared = $derived(t('start.cleared'));

  const nameLength = $derived(longest(...START_PARTS.map((part) => t(NAMES[part]))));
  const stateLength = $derived(longest(loading, ready));
  const callLength = $derived(longest(boarding, cleared));

  const call = $derived.by(() => {
    if (start.phase !== 'boarding') return cleared;
    return written > 0 ? boarding : '';
  });
  const leaving = $derived(start.phase === 'leaving' || start.phase === 'gone');
</script>

<div class="start" class:leaving style:--sheet-gap="{SHEET_GAP}ms" aria-hidden="true">
  <div class="ground"></div>
  <div class="board" class:shown>
    <div class="head">
      <span class="wordmark">{t('app.name')}</span>
      <span class="flaps call">
        {#each letters(call, callLength) as letter, column (column)}
          <SplitFlap {letter} {column} />
        {/each}
      </span>
    </div>
    <div class="rows">
      <small>{t('console.fresh.flight')}</small>
      <small>{t('console.fresh.destination')}</small>
      <small>{t('console.fresh.status')}</small>
      {#each START_PARTS as part, row (part)}
        {@const there = row < written}
        {@const done = start.isReady(part)}
        <span class="flaps number" data-part={part}>
          {#each letters(there ? flight(row) : '', flight(row).length) as letter, column (column)}
            <SplitFlap {letter} {column} />
          {/each}
        </span>
        <span class="flaps name">
          {#each letters(there ? t(NAMES[part]) : '', nameLength) as letter, column (column)}
            <SplitFlap {letter} {column} />
          {/each}
        </span>
        <span class="state" class:there class:done>
          <i class="lamp"></i>
          <span class="flaps">
            {#each letters(there ? (done ? ready : loading) : '', stateLength) as letter, column (column)}
              <SplitFlap {letter} {column} />
            {/each}
          </span>
        </span>
      {/each}
    </div>
  </div>
  <div class="sheets">
    <!-- eslint-disable-next-line @typescript-eslint/no-unused-vars -->
    {#each { length: SHEETS } as _, sheet (sheet)}
      <i style:--sheet={sheet}></i>
    {/each}
  </div>
</div>

<style>
  .start {
    position: fixed;
    inset: 0;
    z-index: calc(var(--layer-toast) + 1);
    display: grid;
    place-items: center;
    overflow: hidden;
    user-select: none;
  }

  .start.leaving {
    pointer-events: none;
  }

  .ground {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(
        closest-side,
        color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent),
        transparent
      ),
      var(--color-surface-ink);
  }

  .board {
    position: relative;
    padding: var(--space-20) var(--space-24) var(--space-24);
    background: color-mix(in srgb, var(--color-surface-panel) var(--tint-strong), transparent);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-dialog);
    opacity: 0;
    transform: translateY(12px);
    transition:
      opacity var(--motion-medium) var(--ease),
      transform var(--motion-medium) var(--ease);
  }

  .board.shown {
    opacity: 1;
    transform: none;
  }

  /* Board and ground go the moment the first sheet covers the whole window: halfway. */
  .leaving .ground,
  .leaving .board {
    opacity: 0;
    transition: opacity 0s linear calc(var(--motion-slow) / 2);
  }

  .head {
    display: flex;
    gap: var(--space-32);
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-16);
  }

  .wordmark {
    padding-right: var(--space-4);
    font-size: var(--font-size-2xl);
    font-style: italic;
    font-weight: var(--font-weight-display);
    letter-spacing: -0.02em;
    color: transparent;
    background: linear-gradient(
      90deg,
      var(--color-brand-primary),
      var(--color-brand-primary-end) 60%,
      var(--color-brand-highlight)
    );
    -webkit-background-clip: text;
    background-clip: text;
  }

  .rows {
    display: grid;
    grid-template-columns: auto auto auto;
    gap: var(--space-6) var(--space-24);
    align-items: center;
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

  .number {
    color: var(--color-text-faint);
  }

  .call {
    color: var(--color-brand-highlight);
  }

  .state {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    color: var(--color-signal-working);
  }

  .state.done {
    color: var(--color-signal-done);
  }

  .state .flaps {
    color: inherit;
  }

  .lamp {
    width: 8px;
    height: 8px;
    background: currentcolor;
    border-radius: var(--radius-full);
    box-shadow: var(--glow-sm) currentcolor;
    opacity: 0;
  }

  .there .lamp {
    opacity: 1;
    animation: blink var(--motion-pulse) ease-in-out infinite;
  }

  .done .lamp {
    animation: none;
  }

  @keyframes blink {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  .sheets {
    position: absolute;
    inset: 0;
  }

  /* Each sheet is wider than the window and slanted like the wordmark. It waits beyond the
     left edge and leaves over the right one. */
  .sheets i {
    position: absolute;
    top: -15%;
    bottom: -15%;
    left: -35vw;
    width: 170vw;
    background: var(--color-brand-primary);
    transform: translateX(-165vw) skewX(-12deg);
  }

  .sheets i:nth-child(2) {
    background: var(--color-brand-primary-end);
  }

  .sheets i:nth-child(3) {
    background: var(--color-brand-highlight);
  }

  .leaving .sheets i {
    animation: sweep var(--motion-slow) ease-in-out calc(var(--sheet) * var(--sheet-gap)) forwards;
  }

  @keyframes sweep {
    to {
      transform: translateX(165vw) skewX(-12deg);
    }
  }
</style>
