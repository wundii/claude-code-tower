<script lang="ts">
  // Favorites with a list on the left and the picked answer on the right, like the other views
  // of a session (spec 0019, G1 and G2). Stands in the view of a session and in the dialog
  // with the favorites of all sessions.
  import type { Snippet } from 'svelte';
  import AnswerText from './AnswerText.svelte';
  import type { Favorite, Locale } from './bridge';
  import { firstLine, holds, isSameFavorite, type FavoritesState } from './favorites.svelte';
  import type { Translate } from './i18n';
  import type { DialogSplit } from './dialogLayout.svelte';
  import SplitPane from './SplitPane.svelte';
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
    split,
    filters,
  }: {
    favorites: FavoritesState;
    /** The favorites to show, the one kept last first. */
    items: Favorite[];
    /** What is said when there are none. */
    empty: string;
    /** Names the project and the session of each favorite. */
    places?: boolean;
    locale: Locale;
    t: Translate;
    listWidth?: ViewListWidthState;
    /** How list and answer share the room of a dialog. It takes the place of `listWidth`. */
    split?: DialogSplit;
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
  {#snippet list()}
    <ul class="view-list" class:shared={split} style:width={split ? null : `${listWidth.width}px`}>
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
            <time>{dayFormat.format(favorite.keptSeconds * 1000)}</time>
          </button>
        </li>
      {/each}
    </ul>
  {/snippet}

  {#snippet detail()}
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
  {/snippet}

  {#if split}
    <SplitPane {split} label={t('dialog.split')} first={list} second={detail} />
  {:else}
    <div class="view-columns" bind:this={columns}>
      {@render list()}
      <Splitter
        width={listWidth.width}
        min={VIEW_LIST_MIN}
        max={VIEW_LIST_MAX}
        label={t('views.resize')}
        origin={() => columns?.getBoundingClientRect().left ?? 0}
        onResize={(width) => listWidth.resize(width)}
      />
      {@render detail()}
    </div>
  {/if}
{/if}

<style>
  .shared {
    flex: 1;
    max-width: none;
  }

  input {
    flex: 1 1 180px;
    max-width: 320px;
    padding: var(--space-4) var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  input:focus {
    border-color: var(--color-brand-secondary);
    outline: none;
  }

  .view-row {
    padding-block: var(--space-6);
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
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  time {
    flex: none;
  }

  .text {
    padding: var(--space-16) var(--space-20) var(--space-24);
    overflow-wrap: anywhere;
    /* Tables in an answer measure their width against this. */
    container-type: inline-size;
    user-select: text;
  }
</style>
