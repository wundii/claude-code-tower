<script lang="ts">
  // The field that narrows the side bar to what fits a text (spec 0017, S1).
  import Button from './Button.svelte';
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

<div class="field">
  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 14 14" fill="none">
    <circle cx="6" cy="6" r="4.2" stroke="currentColor" stroke-width="1.4" />
    <path d="m9.2 9.2 3.3 3.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
  </svg>
  <input
    type="text"
    role="searchbox"
    autocomplete="off"
    spellcheck="false"
    placeholder={t('sidebar.filter.label')}
    aria-label={t('sidebar.filter.label')}
    bind:this={field}
    bind:value={query}
    onkeydown={onKeydown}
  />
  {#if query !== ''}
    <Button
      variant="quiet"
      size="sm"
      icon
      label={t('sidebar.filter.clear')}
      onclick={() => {
        query = '';
        field?.focus();
      }}
    >
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
        <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
      </svg>
    </Button>
  {/if}
</div>

<style>
  .field {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    height: 30px;
    padding: 0 var(--space-4) 0 var(--space-8);
    color: var(--color-text-faint);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  .field:focus-within {
    border-color: var(--color-brand-primary);
  }

  svg {
    flex: none;
  }

  input {
    flex: 1;
    min-width: 0;
    padding: 0;
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    background: none;
    border: 0;
    outline: none;
  }
</style>
