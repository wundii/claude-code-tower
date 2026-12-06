<script lang="ts">
  // The search over all sessions: a field for the text and the hits the core found, a group
  // per session, the most recently active first. A picked hit opens its session.
  import type { Locale, SearchHit, SessionHits, Speaker, TextKey } from './bridge';
  import type { GlobalSearchState } from './globalSearch.svelte';
  import type { Translate } from './i18n';

  let {
    search,
    locale,
    t,
    canOpen = () => true,
  }: {
    search: GlobalSearchState;
    locale: Locale;
    t: Translate;
    /** Whether the session of these hits can be shown. One that runs outside Tower cannot. */
    canOpen?: (session: SessionHits) => boolean;
  } = $props();

  const WHO_TEXTS: Record<Speaker, TextKey> = {
    you: 'search.all.who.you',
    claude: 'search.all.who.claude',
    tool: 'search.all.who.tool',
    title: 'search.all.who.title',
  };

  const result = $derived(search.result);
  const found = $derived(result?.sessions ?? []);
  /** All hits in the order they are shown, for the arrow keys. */
  const rows = $derived(
    found.flatMap((session) =>
      canOpen(session) ? session.hits.map((hit) => ({ session, hit })) : [],
    ),
  );
  const hitCount = $derived(found.reduce((count, session) => count + session.hits.length, 0));

  /** The place of the hit the keyboard is on, among `rows`. */
  let selected = $state(0);
  let field = $state<HTMLInputElement>();
  let list = $state<HTMLDivElement>();

  $effect(() => field?.focus());

  // Other hits: the keyboard starts at the first again.
  $effect(() => {
    void result;
    selected = 0;
  });

  $effect(() => {
    void selected;
    void rows;
    list?.querySelector('.selected')?.scrollIntoView({ block: 'nearest' });
  });

  const dayFormat = $derived(
    new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }),
  );
  const timeFormat = $derived(
    new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  );

  /** What is said instead of hits, if anything. */
  const note = $derived.by(() => {
    if (search.failed) return t('search.all.error');
    if (result === null || result.tooShort) return t('search.all.hint');
    if (found.length === 0) return t('search.all.no_match');

    return null;
  });

  const status = $derived.by(() => {
    if (search.searching) return t('search.all.searching');
    if (note !== null) return '';

    return t('search.all.count', { hits: `${hitCount}`, sessions: `${found.length}` });
  });

  function folderName(path: string): string {
    return path.split('/').filter(Boolean).pop() ?? path;
  }

  function isSelected(hit: SearchHit): boolean {
    return rows[selected]?.hit === hit;
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      search.close();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = selected + (event.key === 'ArrowDown' ? 1 : -1);
      selected = Math.max(0, Math.min(next, rows.length - 1));
      return;
    }

    const inField = event.target === field;
    if (event.key === 'Enter' && inField && !event.isComposing && !search.searching) {
      event.preventDefault();
      const row = rows[selected];
      if (row) search.pick(row.session, row.hit);
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) search.close();
  }}
>
  <div class="dialog" role="dialog" aria-modal="true" aria-label={t('search.all.title')}>
    <header>
      <h2>{t('search.all.title')}</h2>
      <button
        type="button"
        class="close"
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={() => search.close()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
        </svg>
      </button>
    </header>

    <div class="tools">
      <input
        type="search"
        autocomplete="off"
        spellcheck="false"
        bind:this={field}
        value={search.query}
        placeholder={t('search.all.field')}
        aria-label={t('search.all.field')}
        oninput={(event) => search.type(event.currentTarget.value)}
      />
      <div class="filters">
        <button
          type="button"
          aria-pressed={search.withTools}
          onclick={() => search.includeTools(!search.withTools)}
        >
          {t('search.all.tools')}
        </button>
        <span class="shown" role="status">{status}</span>
      </div>
    </div>

    {#if note !== null}
      <p class="note">{note}</p>
    {:else}
      <div class="list" class:stale={search.searching} bind:this={list}>
        {#each found as session (session.sessionId)}
          {@const open = canOpen(session)}
          <section aria-label={session.title}>
            <h3>
              <span class="project">{folderName(session.projectPath)}</span>
              <span class="session">{session.title}</span>
              {#if !open}
                <span class="outside">{t('sessions.new.running_outside')}</span>
              {/if}
              <time>{dayFormat.format(session.lastActiveSeconds * 1000)}</time>
            </h3>
            <ol>
              {#each session.hits as hit, position (position)}
                <li>
                  <button
                    type="button"
                    class="hit {hit.who}"
                    class:selected={isSelected(hit)}
                    disabled={!open}
                    onclick={() => search.pick(session, hit)}
                  >
                    <span class="who">{t(WHO_TEXTS[hit.who])}</span>
                    <!-- prettier-ignore -->
                    <span class="excerpt">{hit.before}<mark>{hit.found}</mark>{hit.after}</span>
                    <time>
                      {hit.atSeconds != null ? timeFormat.format(hit.atSeconds * 1000) : ''}
                    </time>
                  </button>
                </li>
              {/each}
            </ol>
            {#if session.hidden > 0}
              <p class="hidden">{t('search.all.hidden', { count: `${session.hidden}` })}</p>
            {/if}
          </section>
        {/each}
        {#if result?.more}
          <p class="more">{t('search.all.more', { count: `${hitCount}` })}</p>
        {/if}
      </div>
    {/if}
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
    width: min(900px, calc(100vw - 48px));
    height: min(720px, calc(100vh - 48px));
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
    align-items: center;
    justify-content: space-between;
    gap: 12px;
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
    flex: none;
    display: grid;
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

  .tools {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  input[type='search'] {
    width: 100%;
    height: 34px;
    padding: 0 12px;
    font: inherit;
    font-size: 13px;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
    outline: none;
  }

  input[type='search']:focus-visible {
    border-color: var(--color-brand-secondary);
  }

  .filters {
    display: flex;
    gap: 6px;
    align-items: center;
    min-height: 26px;
  }

  .filters button {
    height: 26px;
    padding: 0 10px;
    font: inherit;
    font-size: 12px;
    color: var(--color-text-muted);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 999px;
    cursor: pointer;
  }

  .filters button:hover {
    color: var(--color-text-strong);
  }

  .filters button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) 24%, transparent);
    border-color: var(--color-brand-secondary);
  }

  .shown {
    margin-left: auto;
    font-size: 11.5px;
    color: var(--color-text-faint);
  }

  .note {
    margin: 16px;
    color: var(--color-text-muted);
  }

  .list {
    flex: 1;
    min-height: 0;
    padding: 4px 16px 16px;
    overflow-y: auto;
    transition: opacity 160ms ease;
  }

  /* The hits of the text before, while those of the new text are on their way. */
  .list.stale {
    opacity: 0.55;
  }

  h3 {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    gap: 8px;
    align-items: baseline;
    margin: 0;
    padding: 12px 2px 6px;
    font-size: 12px;
    font-weight: 400;
    background: var(--color-surface-panel);
  }

  .project {
    flex: none;
    font-family: var(--font-code);
    color: var(--color-brand-secondary-end);
  }

  .session {
    overflow: hidden;
    font-size: 13px;
    font-weight: 600;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .outside {
    flex: none;
    padding: 0 8px;
    font-size: 11px;
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 999px;
  }

  h3 time {
    flex: none;
    margin-left: auto;
  }

  time {
    font-family: var(--font-code);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-faint);
    white-space: nowrap;
  }

  ol {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .hit {
    --tone: var(--color-brand-secondary-end);

    display: grid;
    grid-template-columns: 58px minmax(0, 1fr) auto;
    gap: 10px;
    align-items: baseline;
    width: 100%;
    padding: 7px 10px;
    font: inherit;
    font-size: 13px;
    line-height: 1.45;
    color: var(--color-text-normal);
    text-align: left;
    background: color-mix(in srgb, var(--tone) 5%, transparent);
    border: 1px solid color-mix(in srgb, var(--tone) 18%, transparent);
    border-left: 2px solid var(--tone);
    border-radius: 7px;
    cursor: pointer;
    transition:
      background 160ms ease,
      border-color 160ms ease;
  }

  .hit.you {
    --tone: var(--color-brand-secondary);
  }

  .hit.claude {
    --tone: var(--color-brand-primary);
  }

  .hit.title {
    --tone: var(--color-brand-highlight);
  }

  .hit.tool {
    --tone: var(--color-feedback-success);
  }

  .hit:hover:not(:disabled),
  .hit.selected {
    background: color-mix(in srgb, var(--tone) 13%, transparent);
    border-color: color-mix(in srgb, var(--tone) 55%, transparent);
  }

  .hit:focus-visible {
    outline: 1px solid var(--tone);
    outline-offset: 1px;
  }

  .hit:disabled {
    cursor: default;
    opacity: 0.55;
  }

  .who {
    justify-self: start;
    padding: 0 8px;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--tone);
    white-space: nowrap;
    background: color-mix(in srgb, var(--tone) 14%, transparent);
    border-radius: 999px;
  }

  .excerpt {
    overflow-wrap: anywhere;
  }

  .tool .excerpt {
    font-family: var(--font-code);
    font-size: 12.5px;
  }

  mark {
    padding: 0 1px;
    color: var(--color-surface-ink);
    background: var(--color-brand-highlight);
    border-radius: 2px;
  }

  .hidden,
  .more {
    margin: 6px 2px 0;
    font-size: 12px;
    color: var(--color-text-muted);
  }

  .more {
    margin-top: 16px;
    padding-top: 12px;
    border-top: 1px solid var(--color-surface-line);
  }

  @media (prefers-reduced-motion: reduce) {
    .dialog {
      animation: none;
    }

    .list {
      transition: none;
    }
  }
</style>
