<script lang="ts">
  // What Git said when something failed (spec 0021, R1).
  import Button from './Button.svelte';
  import DialogFrame from './DialogFrame.svelte';
  import type { Translate } from './i18n';

  let { output, t, onClose }: { output: string; t: Translate; onClose: () => void } = $props();

  let closeButton = $state<HTMLButtonElement>();

  $effect(() => closeButton?.focus());
</script>

<DialogFrame name="git-output" step="m" title={t('git_log.remote.output')} {t} {onClose}>
  <pre>{output}</pre>

  {#snippet actions()}
    <Button size="lg" bind:element={closeButton} onclick={onClose}>
      {t('dialog.close')}
    </Button>
  {/snippet}
</DialogFrame>

<style>
  pre {
    min-height: 0;
    margin: var(--space-16) var(--space-16) var(--space-16) var(--space-20);
    padding: var(--space-12);
    overflow: auto;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-editor-text);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: var(--color-editor-background);
    border-radius: var(--radius-lg);
    user-select: text;
  }
</style>
