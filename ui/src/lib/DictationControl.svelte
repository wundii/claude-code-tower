<script lang="ts">
  // The microphone in the composer's toolbar (spec 0022): records as long as the button or
  // the user's key is held. How far the dictation is shows the wave at the field.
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

  button {
    display: grid;
    place-items: center;
    width: 30px;
    height: 26px;
    padding: 0;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    cursor: pointer;
    transition:
      color var(--motion-fast) var(--ease),
      border-color var(--motion-fast) var(--ease),
      background-color var(--motion-fast) var(--ease);
  }

  button:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  button.on {
    color: var(--color-surface-ink);
    background: linear-gradient(135deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border-color: transparent;
  }

  button.busy {
    animation: recognizing var(--motion-pulse) ease-in-out infinite;
  }

  @keyframes recognizing {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    button.busy {
      animation: none;
    }
  }
</style>
