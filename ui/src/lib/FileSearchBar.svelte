<script lang="ts">
  // The search in a shown file: a field for the text, which place of how many is shown, the
  // way to the next and the previous one. The file's view finds and marks the places.
  import type { FileSearchState } from './fileSearch.svelte';
  import type { Translate } from './i18n';

  let { search, t }: { search: FileSearchState; t: Translate } = $props();

  let field = $state<HTMLInputElement>();

  // The keyboard goes to the field each time the search is asked for, also if it is open.
  $effect(() => {
    void search.asked;
    field?.focus();
    field?.select();
  });

  const count = $derived(
    search.total === 0
      ? t('search.session.none')
      : t('search.session.count', {
          current: `${search.position + 1}`,
          total: `${search.total}`,
        }),
  );

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      search.close();
      return;
    }

    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      search.step(event.shiftKey ? -1 : 1);
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="bar" role="search" aria-label={t('file.search.label')} onkeydown={onKeydown}>
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
    <circle cx="6" cy="6" r="4.2" stroke="currentColor" stroke-width="1.4" />
    <path d="M9.2 9.2L13 13" stroke="currentColor" stroke-width="1.4" />
  </svg>
  <input
    type="text"
    autocomplete="off"
    spellcheck="false"
    placeholder={t('file.search.field')}
    aria-label={t('file.search.field')}
    bind:this={field}
    value={search.query}
    oninput={(event) => search.type(event.currentTarget.value)}
  />
  <span class="count" class:none={search.total === 0} role="status">
    {search.query.trim() === '' ? '' : count}
  </span>
  <button
    type="button"
    title={t('search.session.previous')}
    aria-label={t('search.session.previous')}
    disabled={search.total === 0}
    onclick={() => search.step(-1)}
  >
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M2 8l4-4 4 4" stroke="currentColor" stroke-width="1.6" />
    </svg>
  </button>
  <button
    type="button"
    title={t('search.session.next')}
    aria-label={t('search.session.next')}
    disabled={search.total === 0}
    onclick={() => search.step(1)}
  >
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M2 4l4 4 4-4" stroke="currentColor" stroke-width="1.6" />
    </svg>
  </button>
  <button
    type="button"
    title={t('dialog.close')}
    aria-label={t('dialog.close')}
    onclick={() => search.close()}
  >
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
      <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
    </svg>
  </button>
</div>

<style>
  .bar {
    display: flex;
    flex: none;
    gap: var(--space-4);
    align-items: center;
    padding: var(--space-4) var(--space-8) var(--space-4) var(--space-16);
    color: var(--color-text-muted);
    background: var(--color-editor-gutter);
    border-bottom: 1px solid var(--color-editor-line);
  }

  .bar > svg {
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
    white-space: nowrap;
  }

  .count.none {
    color: var(--color-feedback-error);
  }

  button {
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

  button:hover:not(:disabled),
  button:focus-visible {
    color: var(--color-text-strong);
    border-color: var(--color-editor-line);
  }

  button:disabled {
    cursor: default;
    opacity: var(--opacity-disabled);
  }
</style>
