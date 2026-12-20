<script lang="ts">
  // How many lines of a file came and went in a commit.
  import type { CommitFile } from './bridge';

  let { file }: { file: CommitFile } = $props();
</script>

<span class="lines">
  {#if file.added}<span class="plus">+{file.added}</span>{/if}
  {#if file.removed}<span class="minus">−{file.removed}</span>{/if}
</span>

<style>
  .lines {
    flex: none;
    display: flex;
    gap: var(--space-6);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
  }

  .plus {
    color: var(--color-feedback-success);
  }

  .minus {
    color: var(--color-feedback-error);
  }
</style>
