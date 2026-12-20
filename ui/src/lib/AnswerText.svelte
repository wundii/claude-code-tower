<script lang="ts">
  // An answer of Claude, drawn as the Markdown it is written in. While the answer is still
  // being written, the words of its last block fade in and a caret stands behind them. Texts
  // of merge requests use it, too.
  import type { Translate } from './i18n';
  import MarkdownBlocks from './MarkdownBlocks.svelte';
  import { withEmoji } from './emoji';
  import { mapText, parseMarkdown } from './markdown';

  let {
    text,
    t,
    streaming = false,
    emoji = false,
  }: {
    text: string;
    t: Translate;
    streaming?: boolean;
    /** Short names like `:tada:` are shown as their emoji, as GitLab and GitHub do. */
    emoji?: boolean;
  } = $props();

  const blocks = $derived(emoji ? mapText(parseMarkdown(text), withEmoji) : parseMarkdown(text));
</script>

<div class="answer"><MarkdownBlocks {blocks} {t} {streaming} /></div>

<style>
  .answer {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    white-space: normal;
  }

  /* Only tables may grow past the width of the conversation; the rest keeps it. */
  .answer > :global(:not(.scroller)) {
    max-width: min(100%, var(--conversation-width));
  }
</style>
