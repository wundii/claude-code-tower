<script lang="ts">
  // The small dialog: a question to answer or one field to fill in, in a box in the middle of
  // the window with Tower's line of colours at its left edge. Escape and a click next to it
  // close it. It stands above everything, also above an open dialog (spec 0030, SK1). What
  // one works or reads in is a `DialogFrame`.
  import type { Snippet } from 'svelte';
  import { keepTabInside, returnFocus } from './dialogFocus';
  import { MOTION_FAST, veil } from './motion';

  let {
    text,
    role = 'dialog',
    onClose,
    children,
    answers,
  }: {
    /** What is asked. It is the name of the dialog, too. */
    text: string;
    /** `alertdialog` for a question before something that does not come back. */
    role?: 'dialog' | 'alertdialog';
    /** Escape or a click next to the dialog: the harmless answer. */
    onClose: () => void;
    /** A field between the question and the answers. */
    children?: Snippet;
    /** The buttons, the harmless one first. */
    answers: Snippet;
  } = $props();

  let dialog = $state<HTMLDivElement>();

  returnFocus();
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') onClose();
    else keepTabInside(event, dialog);
  }}
/>

<div
  class="backdrop dialog-behind"
  transition:veil={{ duration: MOTION_FAST }}
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}
>
  <div class="dialog dialog-line" {role} aria-modal="true" aria-label={text} bind:this={dialog}>
    <p>{text}</p>
    {@render children?.()}
    <div class="answers">{@render answers()}</div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--layer-dialog);
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent);
  }

  .dialog {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    width: min(440px, calc(100vw - 48px));
    max-height: calc(100vh - 48px);
    padding: var(--space-20) var(--space-20) var(--space-16) var(--space-24);
    overflow: auto;
    background: var(--color-surface-panel);
    box-shadow: var(--shadow-dialog);
    animation: arrive var(--motion-fast) var(--ease) backwards;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }

  p {
    margin: 0;
    line-height: 1.5;
    color: var(--color-text-strong);
  }

  .answers {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-8);
  }
</style>
