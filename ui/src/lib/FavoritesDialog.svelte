<script lang="ts">
  // The favorites of all sessions (spec 0023), from the Tower menu.
  import type { Locale } from './bridge';
  import DialogFrame from './DialogFrame.svelte';
  import { DialogSplit, keptDialogLayout } from './dialogLayout.svelte';
  import type { FavoritesState } from './favorites.svelte';
  import FavoritesList from './FavoritesList.svelte';
  import type { Translate } from './i18n';

  let {
    favorites,
    sessionId,
    locale,
    t,
  }: {
    favorites: FavoritesState;
    /** The session shown behind the dialog, to narrow the list down to it. */
    sessionId: string | null;
    locale: Locale;
    t: Translate;
  } = $props();

  let onlyThis = $state(false);
  let content = $state<HTMLDivElement>();
  const split = new DialogSplit('favorites', 0.36, keptDialogLayout());

  const narrowed = $derived(onlyThis && sessionId !== null);
  const items = $derived(
    narrowed && sessionId !== null ? favorites.ofSession(sessionId) : favorites.list,
  );

  $effect(() => content?.querySelector('input')?.focus());
</script>

<DialogFrame
  name="favorites"
  step="xl"
  title={t('favorites.title')}
  {t}
  onClose={() => favorites.close()}
>
  <div class="content" bind:this={content}>
    <FavoritesList
      {favorites}
      {items}
      empty={narrowed ? t('favorites.empty_session') : t('favorites.empty')}
      places
      {split}
      {locale}
      {t}
    >
      {#snippet filters()}
        {#if sessionId !== null}
          <button
            type="button"
            class="view-chip"
            aria-pressed={onlyThis}
            onclick={() => (onlyThis = !onlyThis)}
          >
            {t('favorites.this_session')}
          </button>
        {/if}
      {/snippet}
    </FavoritesList>
  </div>
</DialogFrame>

<style>
  .content {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
</style>
