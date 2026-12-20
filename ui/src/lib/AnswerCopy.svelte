<script lang="ts">
  // The copy button in the margin left of an answer, below the star (spec 0023): puts the
  // answer as Markdown into the clipboard, as "Copy" does for a favorite. Quiet until the
  // pointer or the focus is on the answer; a tick says for a moment that it worked.
  import { onDestroy } from 'svelte';
  import Button from './Button.svelte';
  import type { Translate } from './i18n';

  let {
    text,
    t,
    label = t('console.answer.copy'),
    inline = false,
  }: {
    text: string;
    t: Translate;
    /** What the button is called, for another kind of text than an answer. */
    label?: string;
    /** In the line of the text instead of the margin, as under a message of the user. */
    inline?: boolean;
  } = $props();

  /** How long the tick stays. */
  const TICK_MS = 1500;

  let copied = $state(false);
  let ticking: ReturnType<typeof setTimeout> | undefined;

  async function copy() {
    await navigator.clipboard.writeText(text);
    copied = true;
    clearTimeout(ticking);
    ticking = setTimeout(() => (copied = false), TICK_MS);
  }

  onDestroy(() => clearTimeout(ticking));

  const title = $derived(copied ? t('console.code.copied') : label);
</script>

<Button
  class={['answer-copy', { copied, inline }]}
  variant="quiet"
  size="sm"
  icon
  tone={copied ? 'success' : undefined}
  {label}
  {title}
  onclick={() => void copy()}
>
  {#if copied}
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path
        d="M2.5 7.4l3 3 6-6.6"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  {:else}
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
      <rect
        x="4.6"
        y="4.6"
        width="7.4"
        height="7.9"
        rx="1.6"
        stroke="currentColor"
        stroke-width="1.2"
      />
      <path
        d="M9.4 2.9V2.6c0-.9-.7-1.6-1.6-1.6H3.6C2.7 1 2 1.7 2 2.6v4.8c0 .9.7 1.6 1.6 1.6h.3"
        stroke="currentColor"
        stroke-width="1.2"
      />
    </svg>
  {/if}
</Button>

<style>
  /* Below the star, in the same margin. */
  :global(.answer-copy) {
    position: absolute;
    top: 26px;
    left: -25px;
    opacity: 0;
  }

  :global(.entry.assistant:hover > .answer-copy),
  :global(.answer-copy:focus-visible),
  :global(.answer-copy.copied) {
    opacity: 1;
  }

  /* Under a message it is always there, quietly. */
  :global(.answer-copy.inline) {
    position: static;
    opacity: 1;
  }
</style>
