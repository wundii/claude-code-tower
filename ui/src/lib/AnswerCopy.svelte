<script lang="ts">
  // The copy button in the margin left of an answer, below the star (spec 0023): puts the
  // answer as Markdown into the clipboard, as "Copy" does for a favorite. Quiet until the
  // pointer or the focus is on the answer; a tick says for a moment that it worked.
  import { onDestroy } from 'svelte';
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

<button
  type="button"
  class:copied
  class:inline
  aria-label={label}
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
</button>

<style>
  /* Below the star, in the same margin. */
  button {
    position: absolute;
    top: 26px;
    left: -25px;
    display: grid;
    place-items: center;
    width: 25px;
    height: 24px;
    padding: 0;
    color: var(--color-text-faint);
    background: none;
    border: 0;
    cursor: pointer;
    opacity: 0;
    transition:
      opacity var(--motion-fast) var(--ease),
      color var(--motion-fast) var(--ease);
  }

  :global(.entry.assistant:hover) > button,
  button:focus-visible,
  button.copied {
    opacity: 1;
  }

  /* Under a message it is always there, quietly. */
  button.inline {
    position: static;
    width: 22px;
    height: 20px;
    opacity: 1;
  }

  button:hover {
    color: var(--color-text-strong);
  }

  button.copied {
    color: var(--color-feedback-success);
  }
</style>
