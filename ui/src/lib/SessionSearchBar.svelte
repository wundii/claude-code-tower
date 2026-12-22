<script lang="ts">
  // The search bar of the console: a field for the text, which hit of how many is shown, the
  // way to the next and the previous hit, and the lenses that say what of the conversation
  // is searched. The console works out the hits and marks them.
  import Button from './Button.svelte';
  import FilterRail from './FilterRail.svelte';
  import type { TextKey } from './bridge';
  import type { Translate } from './i18n';
  import { SEARCH_LENSES, type SearchLens } from './sessionSearch';
  import type { SessionSearchState } from './sessionSearch.svelte';
  import TextField from './TextField.svelte';

  let {
    search,
    t,
    onClose,
  }: {
    search: SessionSearchState;
    /** How many hits there are. */
    t: Translate;
    /** The user closed the bar. */
    onClose: () => void;
  } = $props();

  const LENS_TEXTS: Record<SearchLens, TextKey> = {
    all: 'search.session.lens.all',
    prompts: 'search.session.lens.prompts',
    questions: 'search.session.lens.questions',
  };

  const total = $derived(search.total);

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
  <FilterRail aria-label={t('search.session.lens_label')}>
    {#each SEARCH_LENSES as lens (lens)}
      <Button filter size="sm" pressed={search.lens === lens} onclick={() => search.look(lens)}>
        {t(LENS_TEXTS[lens])}
      </Button>
    {/each}
  </FilterRail>
  <TextField
    class="find"
    search
    placeholder={t('search.session.field')}
    aria-label={t('search.session.field')}
    bind:element={field}
    value={search.query}
    oninput={(event) => search.type(event.currentTarget.value)}
  />
  <span class="count" class:none={total === 0} role="status">
    {search.query.trim() === '' ? '' : count}
  </span>
  <Button
    variant="quiet"
    icon
    label={t('search.session.previous')}
    disabled={total === 0}
    onclick={() => search.step(-1, total)}
  >
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M2 8l4-4 4 4" stroke="currentColor" stroke-width="1.6" />
    </svg>
  </Button>
  <Button
    variant="quiet"
    icon
    label={t('search.session.next')}
    disabled={total === 0}
    onclick={() => search.step(1, total)}
  >
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M2 4l4 4 4-4" stroke="currentColor" stroke-width="1.6" />
    </svg>
  </Button>
  <Button variant="quiet" icon label={t('dialog.close')} onclick={onClose}>
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
      <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
    </svg>
  </Button>
</div>

<style>
  /* The search is a bar of its own below the head of the session: the name and the tabs
     stay as they are, and no message is covered. It comes down from the head. */
  .bar {
    display: flex;
    flex: none;
    gap: var(--space-4);
    align-items: center;
    padding: var(--space-4) var(--space-12) var(--space-4) var(--space-16);
    color: var(--color-text-muted);
    border-bottom: 1px solid var(--color-surface-line);
    animation: arrive var(--motion-medium) var(--ease) both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-8px);
    }
  }

  .bar :global(.find) {
    flex: 1 1 220px;
    min-width: 90px;
    margin-left: var(--space-8);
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

  @media (prefers-reduced-motion: reduce) {
    .bar {
      animation: none;
    }
  }
</style>
