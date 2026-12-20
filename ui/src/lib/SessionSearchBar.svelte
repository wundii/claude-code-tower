<script lang="ts">
  // The search bar of the console: a field for the text, which hit of how many is shown, the
  // way to the next and the previous hit, and the lenses that say what of the conversation
  // is searched. The console works out the hits and marks them.
  import type { TextKey } from './bridge';
  import type { Translate } from './i18n';
  import { SEARCH_LENSES, type SearchLens } from './sessionSearch';
  import type { SessionSearchState } from './sessionSearch.svelte';

  let {
    search,
    total,
    t,
    onClose,
  }: {
    search: SessionSearchState;
    /** How many hits there are. */
    total: number;
    t: Translate;
    /** The user closed the bar. */
    onClose: () => void;
  } = $props();

  const LENS_TEXTS: Record<SearchLens, TextKey> = {
    all: 'search.session.lens.all',
    prompts: 'search.session.lens.prompts',
    questions: 'search.session.lens.questions',
  };

  let field = $state<HTMLInputElement>();

  // The keyboard goes to the field each time the bar is asked for, also if it is open.
  $effect(() => {
    void search.asked;
    field?.focus();
    field?.select();
  });

  const count = $derived(
    total === 0
      ? t('search.session.none')
      : t('search.session.count', { current: `${search.position + 1}`, total: `${total}` }),
  );

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      search.step(event.shiftKey ? -1 : 1, total);
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="bar" role="search" aria-label={t('search.session.open')} onkeydown={onKeydown}>
  <div class="row">
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
      <circle cx="6" cy="6" r="4.2" stroke="currentColor" stroke-width="1.4" />
      <path d="M9.2 9.2L13 13" stroke="currentColor" stroke-width="1.4" />
    </svg>
    <input
      type="text"
      autocomplete="off"
      spellcheck="false"
      placeholder={t('search.session.field')}
      aria-label={t('search.session.field')}
      bind:this={field}
      value={search.query}
      oninput={(event) => search.type(event.currentTarget.value)}
    />
    <span class="count" class:none={total === 0} role="status">
      {search.query.trim() === '' ? '' : count}
    </span>
    <button
      type="button"
      title={t('search.session.previous')}
      aria-label={t('search.session.previous')}
      disabled={total === 0}
      onclick={() => search.step(-1, total)}
    >
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M2 8l4-4 4 4" stroke="currentColor" stroke-width="1.6" />
      </svg>
    </button>
    <button
      type="button"
      title={t('search.session.next')}
      aria-label={t('search.session.next')}
      disabled={total === 0}
      onclick={() => search.step(1, total)}
    >
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M2 4l4 4 4-4" stroke="currentColor" stroke-width="1.6" />
      </svg>
    </button>
    <button
      type="button"
      title={t('dialog.close')}
      aria-label={t('dialog.close')}
      onclick={onClose}
    >
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
        <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
      </svg>
    </button>
  </div>
  <div class="lenses" role="group" aria-label={t('search.session.lens_label')}>
    {#each SEARCH_LENSES as lens (lens)}
      <button type="button" aria-pressed={search.lens === lens} onclick={() => search.look(lens)}>
        {t(LENS_TEXTS[lens])}
      </button>
    {/each}
  </div>
</div>

<style>
  .bar {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    width: 420px;
    max-width: calc(100% - 32px);
    padding: var(--space-8) var(--space-8) var(--space-8) var(--space-12);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent),
      0 12px 30px color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent),
      0 0 18px color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
    animation: arrive 180ms ease-out both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }

  .row {
    display: flex;
    gap: var(--space-4);
    align-items: center;
    color: var(--color-text-muted);
  }

  .row > svg {
    flex: none;
    margin-right: var(--space-4);
  }

  input {
    flex: 1;
    min-width: 0;
    height: 28px;
    padding: 0 var(--space-4);
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    background: none;
    border: 0;
    outline: none;
  }

  input::placeholder {
    color: var(--color-text-faint);
  }

  .count {
    flex: none;
    padding: 0 var(--space-6);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .count.none {
    color: var(--color-feedback-error);
  }

  .row button {
    flex: none;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    color: var(--color-text-muted);
    background: none;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .row button:hover:not(:disabled),
  .row button:focus-visible {
    color: var(--color-text-strong);
    border-color: var(--color-surface-line-strong);
  }

  .row button:disabled {
    cursor: default;
    opacity: 0.4;
  }

  .lenses {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-6);
  }

  .lenses button {
    height: 24px;
    padding: 0 var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
    cursor: pointer;
  }

  .lenses button:hover {
    color: var(--color-text-strong);
  }

  .lenses button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
    border-color: var(--color-brand-secondary);
  }

  @media (prefers-reduced-motion: reduce) {
    .bar {
      animation: none;
    }
  }
</style>
