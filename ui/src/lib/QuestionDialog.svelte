<script lang="ts">
  // The small dialog: a question to answer or one field to fill in, in the middle of the
  // window. It looks like the small stage of Claude's questions (spec 0047, FB12): a slanted
  // sheet of colour with a word on it, the question beside it. Escape and a click next to it
  // close it. It stands above everything, also above an open dialog (spec 0030, SK1). What
  // one works or reads in is a `DialogFrame`.
  import type { Snippet } from 'svelte';
  import { keepTabInside, returnFocus } from './dialogFocus';
  import { MOTION_FAST, veil } from './motion';

  let {
    topic,
    text,
    role = 'dialog',
    onClose,
    children,
    answers,
  }: {
    /** One short word for the sheet of colour: what this is about. */
    topic: string;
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
  <div class="dialog" {role} aria-modal="true" aria-label={text} bind:this={dialog}>
    <div class="sheet">{topic}</div>
    <div class="side">
      <p>{text}</p>
      {#if children}
        <div class="field-line">{@render children()}</div>
      {/if}
      <div class="answers">{@render answers()}</div>
    </div>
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
    display: grid;
    grid-template-columns: 128px 1fr;
    width: min(540px, calc(100vw - 48px));
    max-height: calc(100vh - 48px);
    overflow: hidden;
    background: var(--color-surface-panel);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-dialog);
    animation: arrive var(--motion-fast) var(--ease) backwards;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }

  .sheet {
    padding: var(--space-20) var(--space-24) var(--space-20) var(--space-16);
    font-size: var(--font-size-xl);
    font-style: italic;
    font-weight: var(--font-weight-display);
    line-height: 20px;
    color: var(--color-surface-ink);
    background: linear-gradient(
      160deg,
      var(--color-brand-primary),
      var(--color-brand-primary-end) 70%,
      var(--color-brand-highlight)
    );
    clip-path: polygon(0 0, 100% 0, calc(100% - 20px) 100%, 0 100%);
    animation: wipe var(--motion-medium) var(--ease) backwards;
  }

  @keyframes wipe {
    from {
      transform: translateX(-100%);
    }
  }

  .side {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    min-width: 0;
    padding: var(--space-20) var(--space-20) var(--space-16) var(--space-12);
    overflow: auto;
  }

  p {
    margin: 0;
    font-weight: var(--font-weight-strong);
    overflow-wrap: anywhere;
    line-height: 1.5;
    color: var(--color-text-strong);
  }

  /* The line to write on is the frame of the field. */
  .field-line {
    display: flex;
    border-bottom: 1px solid var(--color-surface-line-strong);
    transition: border-color var(--motion-fast) var(--ease);
  }

  /* The field takes the whole line; by itself it is only as wide as an empty input. */
  .field-line > :global(*) {
    flex: 1;
  }

  .field-line:focus-within {
    border-color: var(--color-brand-primary);
  }

  .answers {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-8);
  }
</style>
