<script lang="ts">
  // Shows that Claude is at work on the turn, from the moment the message is sent until the
  // turn is over: moving bars and how long it runs. What it does stands in the conversation.
  // Once the turn is over and work goes on beside it, a quiet form says so (spec 0033, HZ6).
  import type { Entry, Locale } from './bridge';
  import type { Translate } from './i18n';
  import { clockText, shortCount, turnStartSeconds } from './turnClock';

  let {
    conversation,
    tokens = 0,
    background = false,
    locale,
    t,
    now = () => Date.now() / 1000,
  }: {
    conversation: Entry[];
    /** How many tokens Claude has written in this turn. Nothing is shown for none. */
    tokens?: number;
    /** The turn is over and only work beside it goes on: see-through, slower, no time. */
    background?: boolean;
    locale: Locale;
    t: Translate;
    /** The time in seconds since 1970. Tests hand in a fixed one. */
    now?: () => number;
  } = $props();

  const started = $derived(turnStartSeconds(conversation));

  let seconds = $state(0);
  // Counts on once a second while the component is shown, that is, while the turn runs.
  $effect(() => {
    const begin = started ?? now();
    const tick = () => (seconds = now() - begin);
    tick();
    const timer = setInterval(tick, 1000);

    return () => clearInterval(timer);
  });

  const time = $derived(clockText(seconds));
  /** The tokens in short, as the terminal writes them: `2,3k`. */
  const count = $derived(shortCount(tokens, locale));
</script>

<div
  class="activity"
  class:background
  role="status"
  aria-label={background
    ? t('console.activity.background')
    : t('console.activity.spoken', { time })}
>
  <span class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
  {#if background}
    <span class="what">{t('console.activity.background')}</span>
  {:else}
    <span class="what">{t('console.activity.working')}</span>
    <span class="time" aria-hidden="true">{t('console.activity.elapsed', { time })}</span>
  {/if}
  {#if !background && tokens > 0}
    <span class="tokens">
      <svg aria-hidden="true" width="9" height="10" viewBox="0 0 9 10" fill="none">
        <path d="M4.5 1v8M1.5 6l3 3 3-3" stroke="currentColor" stroke-width="1.3" />
      </svg>
      {t('console.activity.tokens', { count })}
    </span>
  {/if}
</div>

<style>
  .activity {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    min-width: 0;
    padding: 0 var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .bars {
    display: inline-flex;
    flex: none;
    gap: var(--space-4);
    align-items: flex-end;
    height: 16px;
  }

  .bars i {
    width: 3px;
    height: 100%;
    background: linear-gradient(to top, var(--color-brand-secondary), var(--color-signal-working));
    border-radius: var(--radius-xs);
    transform-origin: bottom;
    animation: rise var(--motion-pulse) ease-in-out infinite;
  }

  .bars i:nth-child(2) {
    animation-delay: -0.9s;
  }

  .bars i:nth-child(3) {
    animation-delay: -0.55s;
  }

  .bars i:nth-child(4) {
    animation-delay: -0.3s;
  }

  .bars i:nth-child(5) {
    animation-delay: -0.7s;
  }

  @keyframes rise {
    0%,
    100% {
      transform: scaleY(0.25);
    }

    50% {
      transform: scaleY(1);
    }
  }

  .what {
    flex: none;
    font-weight: var(--font-weight-strong);
    color: var(--color-signal-working);
  }

  .background {
    opacity: var(--opacity-muted);
  }

  .background .bars i {
    animation-duration: var(--motion-breath);
  }

  .background .what {
    font-weight: var(--font-weight-strong);
  }

  .time {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }

  .tokens {
    display: inline-flex;
    flex: none;
    gap: var(--space-6);
    align-items: center;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }

  @media (prefers-reduced-motion: reduce) {
    .bars i {
      transform: scaleY(0.6);
      animation: none;
    }
  }
</style>
