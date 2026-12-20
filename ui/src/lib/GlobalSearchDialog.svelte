<script lang="ts">
  // The search over all sessions: a field for the text and the hits the core found, a group
  // per session, the most recently active first. A picked hit opens its session.
  import type { Locale, SearchHit, SessionHits, Speaker, TextKey } from './bridge';
  import DialogFrame from './DialogFrame.svelte';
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

<DialogFrame
  name="global-search"
  step="l"
  title={t('search.all.title')}
  {t}
  onClose={() => search.close()}
>
  <div class="dialog-find">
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
  </div>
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
</DialogFrame>

<style>
  .filters {
    display: flex;
    gap: var(--space-6);
    align-items: center;
    min-height: 26px;
    padding: var(--space-12) var(--space-16) var(--space-8) var(--space-20);
  }

  .filters button {
    height: 26px;
    padding: 0 var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
    cursor: pointer;
  }

  .filters button:hover {
    color: var(--color-text-strong);
  }

  .filters button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
    border-color: var(--color-brand-secondary);
  }

  .shown {
    margin-left: auto;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .note {
    margin: var(--space-16);
    color: var(--color-text-muted);
  }

  .list {
    flex: 1;
    min-height: 0;
    padding: var(--space-4) var(--space-16) var(--space-16);
    overflow-y: auto;
    transition: opacity var(--motion-fast) var(--ease);
  }

  /* The hits of the text before, while those of the new text are on their way. */
  .list.stale {
    opacity: var(--opacity-muted);
  }

  h3 {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    gap: var(--space-8);
    align-items: baseline;
    margin: 0;
    padding: var(--space-12) var(--space-2) var(--space-6);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-normal);
    background: var(--color-surface-panel);
  }

  .project {
    flex: none;
    font-family: var(--font-code);
    color: var(--color-brand-secondary-end);
  }

  .session {
    overflow: hidden;
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .outside {
    flex: none;
    padding: 0 var(--space-8);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
  }

  h3 time {
    flex: none;
    margin-left: auto;
  }

  time {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-faint);
    white-space: nowrap;
  }

  ol {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .hit {
    --tone: var(--color-brand-secondary-end);

    display: grid;
    grid-template-columns: 58px minmax(0, 1fr) auto;
    gap: var(--space-10);
    align-items: baseline;
    width: 100%;
    padding: var(--space-8) var(--space-10);
    font: inherit;
    font-size: var(--font-size-md);
    line-height: 1.45;
    color: var(--color-text-normal);
    text-align: left;
    background: color-mix(in srgb, var(--tone) var(--tint-hover), transparent);
    border: 1px solid color-mix(in srgb, var(--tone) var(--tint-soft), transparent);
    border-left: 2px solid var(--tone);
    border-radius: var(--radius-md);
    cursor: pointer;
    transition:
      background var(--motion-fast) var(--ease),
      border-color var(--motion-fast) var(--ease);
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
    background: color-mix(in srgb, var(--tone) var(--tint-hover), transparent);
    border-color: color-mix(in srgb, var(--tone) var(--tint-strong), transparent);
  }

  .hit:focus-visible {
    outline: 1px solid var(--tone);
    outline-offset: 1px;
  }

  .hit:disabled {
    cursor: default;
    opacity: var(--opacity-muted);
  }

  .who {
    justify-self: start;
    padding: 0 var(--space-8);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--tone);
    white-space: nowrap;
    background: color-mix(in srgb, var(--tone) var(--tint-hover), transparent);
    border-radius: var(--radius-full);
  }

  .excerpt {
    overflow-wrap: anywhere;
  }

  .tool .excerpt {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
  }

  mark {
    padding: 0 1px;
    color: var(--color-surface-ink);
    background: var(--color-brand-highlight);
    border-radius: var(--radius-xs);
  }

  .hidden,
  .more {
    margin: var(--space-6) var(--space-2) 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .more {
    margin-top: var(--space-16);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-surface-line);
  }

  @media (prefers-reduced-motion: reduce) {
    .list {
      transition: none;
    }
  }
</style>
