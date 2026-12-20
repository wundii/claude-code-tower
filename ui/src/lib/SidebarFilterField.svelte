<script lang="ts">
  // The field that narrows the side bar to what fits a text (spec 0017, S1).
  import TextField from './TextField.svelte';
  import type { Translate } from './i18n';

  let {
    query = $bindable(''),
    t,
    onEnter,
    onLeave = () => {},
    focused = false,
  }: {
    query?: string;
    t: Translate;
    /** The user takes the first hit. */
    onEnter: () => void;
    /** Escape: the text is gone and the user is done here. */
    onLeave?: () => void;
    /** The field takes the focus when it comes up. */
    focused?: boolean;
  } = $props();

  let field = $state<HTMLInputElement>();

  $effect(() => {
    if (focused) field?.focus();
  });

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      onEnter();
    }
    if (event.key !== 'Escape') return;

    // Meant for the filter alone: elsewhere Escape stops Claude or closes a view.
    event.stopPropagation();
    event.preventDefault();
    query = '';
    field?.blur();
    onLeave();
  }
</script>

<div class="place">
  <TextField
    search
    class="filter"
    clear={t('sidebar.filter.clear')}
    placeholder={t('sidebar.filter.label')}
    aria-label={t('sidebar.filter.label')}
    bind:element={field}
    bind:value={query}
    onkeydown={onKeydown}
  />
</div>

<style>
  .place {
    display: flex;
  }

  .place :global(.filter) {
    flex: 1;
  }
</style>
