<script lang="ts">
  // Asks the user to confirm something that cannot be taken back. Escape and a click next to
  // the dialog cancel. It stands above everything, also above an open dialog (spec 0030, SK1).
  import { keepTabInside, returnFocus } from './dialogFocus';
  import { veil } from './motion';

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
  transition:veil={{ duration: 200 }}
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
      <button type="button" bind:this={cancelButton} onclick={onCancel}>{cancelLabel}</button>
      <button class="confirm" type="button" onclick={onConfirm}>{confirmLabel}</button>
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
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
    box-shadow: 0 24px 80px
      color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent);
    animation: arrive 200ms ease-out backwards;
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

  button {
    min-height: 36px;
    padding: 0 var(--space-16);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    cursor: pointer;
  }

  button:hover {
    border-color: var(--color-text-muted);
  }

  button.confirm {
    border-color: var(--color-feedback-error);
  }
</style>
