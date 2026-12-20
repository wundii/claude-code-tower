<script lang="ts">
  // The recording at the foot of the message (spec 0022, S1): the voice runs through as a wave
  // from right to left, with what is going on, how long it is and what the keys do. While the
  // speech is recognized the wave stands still and a shimmer runs over it. What comes of it,
  // like nothing understood or the message about to go out, stays here for a moment (S4).
  import { onDestroy } from 'svelte';
  import { slide } from 'svelte/transition';
  import { SEND_DELAY_MS, type DictationState } from './dictation.svelte';
  import { shortcutText } from './dictationKey.svelte';
  import type { Translate } from './i18n';
  import { MOTION_FAST, motionDuration } from './motion';

  let { dictation, t }: { dictation: DictationState; t: Translate } = $props();

  /** As many bars as fit into a wide window; older ones fall off on the left. */
  const BARS = 160;
  /** How often the wave takes the level, in milliseconds. */
  const STEP_MS = 70;
  /** The height of silence, of 1: a dotted line. */
  const SILENCE = 0.05;

  let levels = $state.raw<number[]>([]);
  let sampling: ReturnType<typeof setInterval> | undefined;

  // A new recording starts with an empty wave. It runs only once the microphone listens, at
  // the tone that says so: before that there is nothing to hear yet.
  $effect(() => {
    const phase = dictation.phase;
    clearInterval(sampling);
    // What was heard stays behind a hint, e.g. how quiet it was when nothing was understood.
    if (phase === 'opening') levels = [];
    if (phase !== 'listening') return;

    sampling = setInterval(() => {
      levels = [...levels.slice(1 - BARS), Math.max(SILENCE, dictation.level)];
    }, STEP_MS);
    return () => clearInterval(sampling);
  });

  onDestroy(() => clearInterval(sampling));

  /** What the row tells: the phase of a recording, or what became of the last one. */
  const shown = $derived.by(() => {
    switch (dictation.phase) {
      case 'opening':
      case 'listening':
      case 'recognizing':
        return dictation.phase;
      case 'ready':
        if (dictation.soon) return 'sending';
        if (dictation.hint === 'dictation.nothing') return 'missed';
        if (dictation.hint === 'dictation.hold') return 'short';
        return null;
    }
  });

  const status = $derived.by(() => {
    switch (shown) {
      case 'opening':
        return t('dictation.opening');
      case 'listening':
        return t('dictation.listening');
      case 'recognizing':
        return t('dictation.recognizing');
      case 'sending':
        return t('dictation.sending');
      case 'missed':
        return t('dictation.nothing');
      case 'short':
        return t('dictation.hold');
      case null:
        return '';
    }
  });

  const time = $derived(
    `${Math.floor(dictation.seconds / 60)}:${String(dictation.seconds % 60).padStart(2, '0')}`,
  );
</script>

<!-- Always there, so a screen reader hears each change of the status. -->
<span class="status-only" role="status">{status}</span>
{#if shown !== null}
  <div class="wave {shown}" transition:slide={{ duration: motionDuration(MOTION_FAST) }}>
    {#if shown === 'missed'}
      <span class="mark" aria-hidden="true">!</span>
    {:else}
      <span class="dot" aria-hidden="true"></span>
    {/if}
    <!-- Drawn by CSS: the words stand in the DOM once, in the status above. -->
    <span class="status" aria-hidden="true" data-text={status}></span>
    {#if shown === 'sending'}
      <span class="countdown" aria-hidden="true" style:--delay="{SEND_DELAY_MS}ms"><i></i></span>
    {:else if shown === 'short'}
      <span class="say">
        {t('dictation.hold_hint', { key: shortcutText(t, dictation.key.shortcut) })}
      </span>
    {:else}
      <span class="lines" aria-hidden="true">
        {#each levels as level, index (index)}
          <i style:--height={level}></i>
        {/each}
      </span>
    {/if}
    {#if shown === 'missed'}
      <span class="say">{t('dictation.nothing_hint')}</span>
    {:else if shown === 'sending'}
      <span class="keys">
        <kbd>Enter</kbd>
        {t('dictation.sends_now')} ·
        <kbd>Esc</kbd>
        {t('dictation.stops_sending')}
      </span>
    {:else if shown === 'short'}
      <!-- The hint says it all. -->
    {:else if dictation.recording}
      <span class="time" aria-hidden="true">{time}</span>
      <span class="keys">
        {dictation.sending.atOnce ? t('dictation.let_go_send') : t('dictation.let_go')} ·
        <kbd>Esc</kbd>
        {t('dictation.discards')}
      </span>
    {:else}
      <span class="keys"><kbd>Esc</kbd> {t('dictation.stops')}</span>
    {/if}
  </div>
{/if}

<style>
  .wave {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    height: 38px;
    margin: 0 var(--space-16);
    font-size: var(--font-size-sm);
    white-space: nowrap;
    border-top: 1px dashed var(--color-surface-line-strong);
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    background: var(--color-brand-primary);
    border-radius: var(--radius-full);
    box-shadow: var(--glow-sm) var(--color-brand-primary);
    animation: blink var(--motion-pulse) ease-in-out infinite;
  }

  /* It pulses from the tone on, like the wave. */
  .opening .dot {
    background: var(--color-text-faint);
    box-shadow: none;
    animation: none;
  }

  .recognizing .dot {
    background: var(--color-brand-secondary);
    box-shadow: var(--glow-sm) var(--color-brand-secondary);
  }

  .status {
    flex: none;
    color: var(--color-text-strong);
  }

  .status::before {
    content: attr(data-text);
  }

  .status-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* Nothing understood: a mark in the colour of a warning, the quiet wave greyed out. */
  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-bold);
    color: var(--color-surface-ink);
    background: var(--color-signal-your-turn);
    border-radius: var(--radius-full);
  }

  .missed .status {
    color: var(--color-signal-your-turn);
  }

  .missed .lines i {
    background: var(--color-surface-line-strong);
  }

  .say {
    flex: none;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .short .dot {
    background: var(--color-text-faint);
    box-shadow: none;
    animation: none;
  }

  .short .say {
    flex: 1;
  }

  .sending .dot {
    background: var(--color-brand-secondary-end);
    box-shadow: var(--glow-sm) var(--color-brand-secondary-end);
  }

  /* The time to stop the message runs out from left to right. */
  .countdown {
    flex: 1;
    height: 4px;
    overflow: hidden;
    background: var(--color-surface-line);
    border-radius: var(--radius-xs);
  }

  .countdown i {
    display: block;
    height: 100%;
    background: linear-gradient(
      90deg,
      var(--color-brand-secondary),
      var(--color-brand-secondary-end)
    );
    border-radius: var(--radius-xs);
    transform-origin: left;
    animation: run-out var(--delay) linear both;
  }

  @keyframes run-out {
    from {
      transform: scaleX(0);
    }

    to {
      transform: scaleX(1);
    }
  }

  /* The newest bar stands on the right. */
  .lines {
    flex: 1;
    display: flex;
    gap: var(--space-2);
    align-items: center;
    justify-content: flex-end;
    min-width: 0;
    height: 26px;
    overflow: hidden;
  }

  .lines i {
    flex: none;
    width: 3px;
    height: calc(var(--height) * 100%);
    min-height: 2px;
    background: linear-gradient(var(--color-brand-primary-end), var(--color-brand-primary));
    border-radius: var(--radius-xs);
  }

  /* The wave stands; a light runs over it while the words are found. */
  .recognizing .lines i {
    background: var(--color-brand-secondary);
  }

  .recognizing .lines {
    mask: linear-gradient(90deg, rgb(0 0 0 / 30%) 35%, #000 50%, rgb(0 0 0 / 30%) 65%);
    mask-size: 300% 100%;
    animation: sweep var(--motion-pulse) linear infinite;
  }

  .time {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
  }

  .keys {
    flex: none;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  kbd {
    padding: 0 var(--space-6);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-sm);
  }

  @keyframes blink {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  @keyframes sweep {
    from {
      mask-position: 100% 0;
    }

    to {
      mask-position: 0 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .dot,
    .recognizing .lines,
    .countdown i {
      animation: none;
    }
  }
</style>
