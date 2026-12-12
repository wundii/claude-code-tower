<script lang="ts">
  // An answer of Claude, drawn as the Markdown it is written in. While the answer is still
  // being written, the words of its last block fade in and a caret stands behind them.
  import type { Translate } from './i18n';
  import MarkdownBlocks from './MarkdownBlocks.svelte';
  import { parseMarkdown } from './markdown';

  let {
    text,
    t,
    streaming = false,
  }: { text: string; t: Translate; streaming?: boolean } = $props();

  const blocks = $derived(parseMarkdown(text));
</script>

<div class="answer"><MarkdownBlocks {blocks} {t} {streaming} /></div>

<style>
  .answer {
    display: flex;
    flex-direction: column;
    gap: 12px;
    white-space: normal;
  }

  /* Only tables may grow past the width of the conversation; the rest keeps it. */
  .answer > :global(:not(.scroller)) {
    max-width: var(--conversation-width);
  }
</style>
