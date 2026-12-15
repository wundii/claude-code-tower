<script lang="ts">
  // The microphone in the composer's toolbar (spec 0022): records as long as the button or
  // the user's key is held, and shows how far the dictation is.
  import { onDestroy } from 'svelte';
  import type { DictationState } from './dictation.svelte';
  import { isDown, isLetGo, shortcutText } from './dictationKey.svelte';
  import type { Translate } from './i18n';

  let {
    dictation,
    sessionId,
    t,
  }: {
    dictation: DictationState;
    /** The session the user speaks for. */
    sessionId: string;
    t: Translate;
  } = $props();

  let root = $state<HTMLDivElement>();
  /** Says which key ends the recording that a key began. */
  let endsWith: (event: KeyboardEvent) => boolean = () => false;

  const name = $derived(t('dictation.start', { key: shortcutText(t, dictation.key.shortcut) }));

  // Without the control nobody hears the key being let go: the microphone must not stay open.
  onDestroy(() => {
    void dictation.release();
    // Nor does anybody hear the Escape that stops a message.
    dictation.holdBack();
  });

  const status = $derived.by(() => {
    switch (dictation.phase) {
      case 'opening':
        return t('dictation.opening');
      case 'listening':
        return t('dictation.listening');
      case 'recognizing':
        return t('dictation.recognizing');
      case 'ready':
        if (dictation.soon) return t('dictation.sending');
        return dictation.hint === null ? '' : t(dictation.hint);
    }
  });

  const time = $derived(
    `${Math.floor(dictation.seconds / 60)}:${String(dictation.seconds % 60).padStart(2, '0')}`,
  );

  /** Keys typed into a dialog or another part of the window are not meant. */
  function isMeant(target: EventTarget | null): boolean {
    const around = root?.closest('.console');
    if (!around || !(target instanceof Node) || target === document.body) return true;

    return around.contains(target);
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && (dictation.phase !== 'ready' || dictation.soon)) {
      // Nothing else closes with the Escape that gives up the dictation.
      event.preventDefault();
      event.stopPropagation();
      dictation.holdBack();
      void dictation.cancel();
      return;
    }

    const { shortcut } = dictation.key;
    if (!isDown(shortcut, event) || !isMeant(event.target)) return;

    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;

    endsWith = (letGo) => isLetGo(shortcut, letGo);
    dictation.press(sessionId);
  }

  /** Letting go of any of the keys ends the recording. */
  function onKeyup(event: KeyboardEvent) {
    if (!dictation.recording || !endsWith(event)) return;

    // A button that has the focus would take the blank for a click.
    event.preventDefault();
    void dictation.release(true);
  }

  function onPointerdown(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (event.button !== 0) return;

    // The caret stays in the message; the button hears of the release wherever it happens.
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    endsWith = () => false;
    dictation.press(sessionId);
  }

  /** With the focus on the button, the blank alone is enough. */
  function onButtonKeydown(event: KeyboardEvent) {
    if (event.code !== 'Space' || event.ctrlKey || event.altKey || event.metaKey) return;

    event.preventDefault();
    if (event.repeat) return;

    endsWith = (letGo) => letGo.code === 'Space';
    dictation.press(sessionId);
  }
</script>

<svelte:window
  onkeydowncapture={onKeydown}
  onkeyup={onKeyup}
  onblur={() => void dictation.release()}
/>

<div class="dictation" bind:this={root}>
  <!-- Above the toolbar, so nothing in it moves when a recording begins. -->
  <div
    class="sign"
    class:shown={status !== ''}
    class:quiet={dictation.phase === 'ready' && !dictation.soon}
  >
    {#if dictation.recording}
      <span class="meter" aria-hidden="true" style:--level={dictation.level}>
        <i></i><i></i><i></i><i></i><i></i>
      </span>
      <span class="time" aria-hidden="true">{time}</span>
    {/if}
    <span role="status">{status}</span>
  </div>
  <button
    type="button"
    class:on={dictation.recording}
    class:busy={dictation.phase === 'recognizing'}
    aria-label={name}
    title={name}
    aria-pressed={dictation.recording}
    onpointerdown={onPointerdown}
    onpointerup={() => void dictation.release(true)}
    onpointercancel={() => void dictation.release()}
    onkeydown={onButtonKeydown}
  >
    <svg aria-hidden="true" width="12" height="15" viewBox="0 0 12 15" fill="none">
      <rect
        x="3.7"
        y="0.7"
        width="4.6"
        height="8"
        rx="2.3"
        stroke="currentColor"
        stroke-width="1.3"
      />
      <path
        d="M1 6.8a5 5 0 0 0 10 0M6 11.8v2.5M3.6 14.3h4.8"
        stroke="currentColor"
        stroke-width="1.3"
        stroke-linecap="round"
      />
    </svg>
  </button>
</div>

<style>
  .dictation {
    position: relative;
  }

  .sign {
    position: absolute;
    right: 0;
    bottom: calc(100% + 24px);
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 12px;
    color: var(--color-text-normal);
    white-space: nowrap;
    pointer-events: none;
  }

  .sign.shown {
    height: 26px;
    padding: 0 11px;
    background: var(--color-surface-panel);
    border: 1px solid color-mix(in srgb, var(--color-brand-highlight) 55%, transparent);
    border-radius: 999px;
  }

  .sign.quiet {
    color: var(--color-text-muted);
    border-color: var(--color-surface-line-strong);
  }

  .time {
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
  }

  .meter {
    display: inline-flex;
    gap: 2px;
    align-items: center;
    height: 16px;
  }

  /* The middle bars move most, like a voice. */
  .meter i {
    --most: 0.55;

    width: 3px;
    height: 100%;
    background: var(--color-brand-highlight);
    border-radius: 2px;
    transform: scaleY(calc(0.15 + 0.85 * var(--level) * var(--most)));
    transition: transform 100ms linear;
  }

  .meter i:nth-child(2),
  .meter i:nth-child(4) {
    --most: 0.8;
  }

  .meter i:nth-child(3) {
    --most: 1;
  }

  button {
    display: grid;
    place-items: center;
    width: 30px;
    height: 26px;
    padding: 0;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 5px;
    cursor: pointer;
    transition:
      color 150ms,
      border-color 150ms,
      background-color 150ms;
  }

  button:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  button.on {
    color: var(--color-surface-ink);
    background: var(--color-brand-highlight);
    border-color: var(--color-brand-highlight);
  }

  button.busy {
    animation: recognizing 1.2s ease-in-out infinite;
  }

  @keyframes recognizing {
    50% {
      opacity: 0.4;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    button.busy {
      animation: none;
    }
  }
</style>
