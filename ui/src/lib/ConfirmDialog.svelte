<script lang="ts">
  // Asks the user to confirm something that cannot be taken back. Escape and a click next to
  // the dialog cancel. It stands above everything, also above an open dialog (spec 0030, SK1).
  import Button from './Button.svelte';
  import QuestionDialog from './QuestionDialog.svelte';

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

<QuestionDialog {text} role="alertdialog" onClose={onCancel}>
  {#snippet answers()}
    <Button variant="quiet" size="lg" bind:element={cancelButton} onclick={onCancel}>
      {cancelLabel}
    </Button>
    <Button variant="danger" size="lg" onclick={onConfirm}>{confirmLabel}</Button>
  {/snippet}
</QuestionDialog>
