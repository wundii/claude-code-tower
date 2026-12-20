<script lang="ts">
  // Asks the user to confirm something that cannot be taken back. Escape and a click next to
  // the dialog cancel. It stands above everything, also above an open dialog (spec 0030, SK1).
  import Button from './Button.svelte';
  import { keepTabInside, returnFocus } from './dialogFocus';
  import { MOTION_FAST, veil } from './motion';

  let {
    text,
    confirmLabel,
    cancelLabel,
    onConfirm,
    onCancel,
  }: {
    text: string;
    confirmLabel: string;
    cancelLabel: string;
    onConfirm: () => void;
    onCancel: () => void;
  } = $props();

  let dialog = $state<HTMLDivElement>();
  let cancelButton = $state<HTMLButtonElement>();

  returnFocus();

  // The harmless answer has the focus.
  $effect(() => cancelButton?.focus());
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') onCancel();
    else keepTabInside(event, dialog);
  }}
/>

<div
  class="backdrop dialog-behind"
  transition:veil={{ duration: MOTION_FAST }}
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) onCancel();
  }}
>
  <div
    class="dialog dialog-line"
    role="alertdialog"
    aria-modal="true"
    aria-label={text}
    bind:this={dialog}
  >
    <p>{text}</p>
    <div class="answers">
      <Button variant="quiet" size="lg" bind:element={cancelButton} onclick={onCancel}>
        {cancelLabel}
      </Button>
      <Button variant="danger" size="lg" onclick={onConfirm}>{confirmLabel}</Button>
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
    position: relative;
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
    margin: 0 0 var(--space-16);
    line-height: 1.5;
    color: var(--color-text-strong);
  }

  .answers {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-8);
  }
</style>
