<script lang="ts">
  // A message the user sent, with the large texts that were pasted into it: each placeholder
  // in the text is a button that shows the whole text below, as in the field to write in.
  import type { PastedPart } from './bridge';
  import type { Translate } from './i18n';

  let { text, pastes, t }: { text: string; pastes: PastedPart[]; t: Translate } = $props();

  type Piece = { text: string } | { paste: PastedPart };

  /** The text cut at the placeholders, in the order they stand. */
  const pieces = $derived.by(() => {
    const found: Piece[] = [];
    let rest = text;
    for (;;) {
      const next = pastes
        .map((paste) => ({ paste, at: rest.indexOf(paste.placeholder) }))
        .filter(({ at }) => at >= 0)
        .sort((one, other) => one.at - other.at)[0];
      if (next === undefined) break;
      if (next.at > 0) found.push({ text: rest.slice(0, next.at) });
      found.push({ paste: next.paste });
      rest = rest.slice(next.at + next.paste.placeholder.length);
    }
    if (rest !== '') found.push({ text: rest });
    return found;
  });

  /** The number of the pasted text that is shown in full, or `null`. */
  let shownNumber = $state<number | null>(null);
  const shown = $derived(pastes.find((paste) => paste.number === shownNumber) ?? null);
</script>

{#snippet look(paste: PastedPart)}
  {@const number = `${paste.number}`}
  <button
    type="button"
    class="paste"
    class:open={paste.number === shownNumber}
    title={t('console.paste.show', { number })}
    aria-expanded={paste.number === shownNumber}
    onclick={() => (shownNumber = paste.number === shownNumber ? null : paste.number)}
  >
    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 14 14" fill="none">
      <path d="M3 1.5h5.5L11 4v8.5H3z" stroke="currentColor" stroke-width="1.2" />
      <path d="M5 6.5h4M5 8.5h4M5 10.5h2.5" stroke="currentColor" stroke-width="1.1" />
    </svg>{paste.placeholder}
  </button>
{/snippet}

<!-- Without blanks between the pieces, so the text stays as it was typed. -->
<!-- prettier-ignore -->
{#each pieces as piece, index (index)}{#if 'paste' in piece}{@render look(piece.paste)}{:else}{piece.text}{/if}{/each}{#if shown !== null}<pre
    aria-label={t('console.paste.show', { number: `${shown.number}` })}>{shown.text}</pre>{/if}

<style>
  .paste {
    display: inline-flex;
    gap: var(--space-6);
    align-items: center;
    padding: 0 var(--space-6);
    font: inherit;
    color: inherit;
    text-align: left;
    background: color-mix(in srgb, var(--color-surface-ink) var(--tint-line), transparent);
    border: 1px solid
      color-mix(in srgb, var(--color-brand-secondary) var(--tint-strong), transparent);
    border-radius: var(--radius-md);
    cursor: pointer;
    transition:
      border-color var(--motion-fast) var(--ease),
      background var(--motion-fast) var(--ease);
  }

  .paste:hover,
  .paste.open {
    background: color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent);
    border-color: var(--color-brand-secondary-end);
  }

  .paste:focus-visible {
    outline: 2px solid var(--color-brand-secondary-end);
    outline-offset: 1px;
  }

  pre {
    max-height: 320px;
    margin: var(--space-8) 0 var(--space-2);
    padding: var(--space-8) var(--space-10);
    overflow: auto;
    font-family: 'Fira Code', monospace;
    font-size: var(--font-size-sm);
    line-height: 1.45;
    color: var(--color-text-normal);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-md);
  }
</style>
