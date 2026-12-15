<script lang="ts">
  // Favorites with a list on the left and the picked answer on the right, like the other views
  // of a session (spec 0019, G1 and G2). Stands in the view of a session and in the dialog
  // with the favorites of all sessions.
  import type { Snippet } from 'svelte';
  import AnswerText from './AnswerText.svelte';
  import type { Favorite, Locale } from './bridge';
  import { firstLine, holds, isSameFavorite, type FavoritesState } from './favorites.svelte';
  import type { Translate } from './i18n';
  import SessionMark from './SessionMark.svelte';
  import Splitter from './Splitter.svelte';
  import { VIEW_LIST_MAX, VIEW_LIST_MIN, ViewListWidthState } from './viewListWidth.svelte';

  let {
    favorites,
    items,
    empty,
    places = false,
    locale,
    t,
    listWidth = new ViewListWidthState(),
    filters,
  }: {
    favorites: FavoritesState;
    /** The favorites to show, in their order. */
    items: Favorite[];
    /** What is said when there are none. */
    empty: string;
    /** Names the project and the session of each favorite. */
    places?: boolean;
    locale: Locale;
    t: Translate;
    listWidth?: ViewListWidthState;
    /** More ways to narrow the list down, next to the search. */
    filters?: Snippet;
  } = $props();

  let columns = $state<HTMLDivElement>();
  let query = $state('');
  let pickedByUser = $state.raw<Favorite | null>(null);

  const shown = $derived(items.filter((favorite) => holds(favorite, query)));
  // The list is read anew with each change, so the pick is found again by what it is.
  const picked = $derived(
    shown.find((favorite) => pickedByUser !== null && isSameFavorite(favorite, pickedByUser)) ??
      shown[0] ??
      null,
  );

  const dayFormat = $derived(
    new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }),
  );

  function placeOf(favorite: Favorite): string {
    const project = favorite.projectPath.split('/').filter(Boolean).pop() ?? favorite.projectPath;
    return `${project} · ${favorite.title ?? t('sessions.untitled')}`;
  }

  function pin(favorite: Favorite) {
    // The answer stays in view while its row moves.
    pickedByUser = favorite;
    void favorites.pin(favorite, !favorite.pinned);
  }

  let copied = $state.raw<Favorite | null>(null);

  async function copy(favorite: Favorite) {
    await navigator.clipboard.writeText(favorite.text);
    copied = favorite;
  }
</script>

<div class="view-tools">
  <input
    type="search"
    autocomplete="off"
    spellcheck="false"
    bind:value={query}
    placeholder={t('favorites.search')}
    aria-label={t('favorites.search')}
  />
  {@render filters?.()}
  <span class="view-count" role="status">
    {t('favorites.count', { shown: `${shown.length}`, total: `${items.length}` })}
  </span>
</div>

{#if items.length === 0}
  <p class="view-note">{empty}</p>
{:else if shown.length === 0}
  <p class="view-note">{t('favorites.no_match')}</p>
{:else}
  <div class="view-columns" bind:this={columns}>
    <ul class="view-list" style:width="{listWidth.width}px">
      {#each shown as favorite (`${favorite.sessionId}\n${favorite.text}`)}
        <li>
          <button
            type="button"
            class="view-row"
            aria-current={favorite === picked}
            onclick={() => (pickedByUser = favorite)}
          >
            <span class="grow">
              <span class="line">{firstLine(favorite.text)}</span>
              {#if places}
                <span class="place">{placeOf(favorite)}</span>
              {/if}
            </span>
            {#if favorite.pinned}
              <SessionMark kind="pinned" label={t('sessions.pin.mark')} />
            {/if}
            <time>{dayFormat.format(favorite.keptSeconds * 1000)}</time>
          </button>
        </li>
      {/each}
    </ul>

    <Splitter
      width={listWidth.width}
      min={VIEW_LIST_MIN}
      max={VIEW_LIST_MAX}
      label={t('views.resize')}
      origin={() => columns?.getBoundingClientRect().left ?? 0}
      onResize={(width) => listWidth.resize(width)}
    />

    <div class="view-detail">
      {#if picked}
        <div class="view-bar">
          {#if places}
            <span class="what" title={picked.projectPath}>{placeOf(picked)}</span>
          {/if}
          <span class="spacer"></span>
          <button
            type="button"
            class="view-button jump"
            onclick={() => void favorites.show(picked)}
          >
            {t('favorites.show')}
          </button>
          <button type="button" class="view-button" onclick={() => pin(picked)}>
            {picked.pinned ? t('sessions.pin.off') : t('sessions.pin.on')}
          </button>
          <button type="button" class="view-button" onclick={() => void copy(picked)}>
            {copied !== null && isSameFavorite(copied, picked)
              ? t('console.code.copied')
              : t('console.code.copy')}
          </button>
          <button
            type="button"
            class="view-button danger"
            onclick={() => favorites.askRemove(picked)}
          >
            {t('favorites.remove')}
          </button>
        </div>
        {#key picked}
          <div class="view-scroll">
            <div class="text"><AnswerText text={picked.text} {t} /></div>
          </div>
        {/key}
      {/if}
    </div>
  </div>
{/if}

<style>
  input {
    flex: 1 1 180px;
    max-width: 320px;
    padding: 4px 10px;
    font: inherit;
    font-size: 12.5px;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 7px;
  }

  input:focus {
    border-color: var(--color-brand-secondary);
    outline: none;
  }

  /* With little room the buttons take a second line instead of running out of sight. */
  .view-bar {
    flex-wrap: wrap;
  }

  .view-row {
    padding-block: 6px;
    font-family: var(--font-text);
  }

  .line,
  .place {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .place,
  time {
    font-size: 11px;
    color: var(--color-text-faint);
  }

  time {
    flex: none;
  }

  .text {
    padding: 18px 20px 24px;
    overflow-wrap: anywhere;
    /* Tables in an answer measure their width against this. */
    container-type: inline-size;
    user-select: text;
  }
</style>
