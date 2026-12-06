<script lang="ts">
  // Asks the user to confirm something that cannot be taken back. Escape and a click next to
  // the dialog cancel.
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

  let cancelButton = $state<HTMLButtonElement>();

  // The harmless answer has the focus.
  $effect(() => cancelButton?.focus());
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') onCancel();
  }}
/>

<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) onCancel();
  }}
>
  <div class="dialog" role="alertdialog" aria-modal="true" aria-label={text}>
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
    z-index: 20;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--color-surface-ink) 70%, transparent);
  }

  .dialog {
    width: min(440px, calc(100vw - 48px));
    padding: 20px;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-primary) 35%, transparent),
      0 24px 60px rgb(0 0 0 / 60%),
      0 0 30px color-mix(in srgb, var(--color-brand-primary) 25%, transparent);
    animation: arrive 240ms ease-out both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  p {
    margin: 0 0 18px;
    line-height: 1.5;
    color: var(--color-text-strong);
  }

  .answers {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  button {
    min-height: 36px;
    padding: 0 16px;
    font-weight: 600;
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
    cursor: pointer;
  }

  button:hover {
    border-color: var(--color-text-muted);
  }

  button.confirm {
    border-color: var(--color-feedback-error);
  }
</style>
