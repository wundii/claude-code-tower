<script lang="ts">
  // The favorites of all sessions (spec 0023), from the Tower menu.
  import type { Locale } from './bridge';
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
  let dialog = $state<HTMLDivElement>();

  const narrowed = $derived(onlyThis && sessionId !== null);
  const items = $derived(
    narrowed && sessionId !== null ? favorites.ofSession(sessionId) : favorites.list,
  );

  $effect(() => dialog?.querySelector('input')?.focus());

  function onKeydown(event: KeyboardEvent) {
    // The question whether to remove one lies above the dialog and takes Escape first.
    if (event.key !== 'Escape' || favorites.asking !== null) return;

    event.preventDefault();
    favorites.close();
  }
</script>

<!-- In the capture phase: the question still stands when its own Escape comes by here. -->
<svelte:window onkeydowncapture={onKeydown} />

<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) favorites.close();
  }}
>
  <div
    class="dialog"
    role="dialog"
    aria-modal="true"
    aria-label={t('favorites.title')}
    bind:this={dialog}
  >
    <header>
      <h2>{t('favorites.title')}</h2>
      <button
        type="button"
        class="close"
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={() => favorites.close()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
        </svg>
      </button>
    </header>

    <FavoritesList
      {favorites}
      {items}
      empty={narrowed ? t('favorites.empty_session') : t('favorites.empty')}
      places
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
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--color-surface-ink) 70%, transparent);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    width: min(1080px, calc(100vw - 48px));
    height: min(720px, calc(100vh - 48px));
    overflow: hidden;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-secondary) 35%, transparent),
      0 24px 60px color-mix(in srgb, var(--color-surface-ink) 85%, transparent),
      0 0 30px color-mix(in srgb, var(--color-brand-secondary) 25%, transparent);
    animation: arrive 240ms ease-out both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  header {
    display: flex;
    flex: none;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 14px 16px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: var(--color-text-strong);
  }

  .close {
    display: grid;
    flex: none;
    place-items: center;
    width: 30px;
    height: 30px;
    color: var(--color-text-muted);
    background: none;
    border: 1px solid transparent;
    border-radius: 8px;
    cursor: pointer;
  }

  .close:hover {
    color: var(--color-text-strong);
    border-color: var(--color-surface-line-strong);
  }

  @media (prefers-reduced-motion: reduce) {
    .dialog {
      animation: none;
    }
  }
</style>
