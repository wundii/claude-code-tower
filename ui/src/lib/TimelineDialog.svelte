<script lang="ts">
  // What a session or the sessions of a project changed: files, branches, commits, pushes and
  // stashes, the oldest at the top. It opens at the newest.
  import type { Locale, TextKey, TimelineEntry, TimelineKind } from './bridge';
  import type { Translate } from './i18n';
  import type { TimelineState } from './timeline.svelte';
  import { countsOf, fits, passes, TIMELINE_FILTERS, type TimelineFilter } from './timelineFilter';

  let {
    timeline,
    locale,
    t,
    onShowToolCall,
    onOpenFile,
    onOpenInEditor,
  }: {
    timeline: TimelineState;
    locale: Locale;
    t: Translate;
    /** Shows the tool call that made a change. Only asked for changes of a single session. */
    onShowToolCall: (toolId: string) => void;
    /** Shows a file that was made or changed. `projectPath` is where relative paths start. */
    onOpenFile: (path: string, projectPath: string) => void;
    /** Opens such a file in the user's editor. */
    onOpenInEditor: (path: string, projectPath: string) => void;
  } = $props();

  const KINDS: Record<TimelineKind, { text: TextKey; tone: 'made' | 'changed' | 'gone' | 'sent' }> =
    {
      fileCreated: { text: 'timeline.kind.file_created', tone: 'made' },
      fileChanged: { text: 'timeline.kind.file_changed', tone: 'changed' },
      fileDeleted: { text: 'timeline.kind.file_deleted', tone: 'gone' },
      branchCreated: { text: 'timeline.kind.branch_created', tone: 'made' },
      branchUpdated: { text: 'timeline.kind.branch_updated', tone: 'changed' },
      branchDeleted: { text: 'timeline.kind.branch_deleted', tone: 'gone' },
      commit: { text: 'timeline.kind.commit', tone: 'sent' },
      push: { text: 'timeline.kind.push', tone: 'sent' },
      stashCreated: { text: 'timeline.kind.stash_created', tone: 'made' },
      stashUpdated: { text: 'timeline.kind.stash_updated', tone: 'changed' },
      stashDeleted: { text: 'timeline.kind.stash_deleted', tone: 'gone' },
    };

  const scope = $derived(timeline.scope);
  const title = $derived(
    scope?.kind === 'session'
      ? t('timeline.title.session', { title: scope.title })
      : scope?.kind === 'project'
        ? t('timeline.title.project', { name: scope.name })
        : t('timeline.title.all'),
  );
  const FILTER_TEXTS: Record<TimelineFilter, TextKey> = {
    all: 'timeline.filter.all',
    files: 'timeline.filter.files',
    branches: 'timeline.filter.branches',
    commits: 'timeline.filter.commits',
    stashes: 'timeline.filter.stashes',
    failed: 'timeline.filter.failed',
  };

  let query = $state('');
  let filter = $state<TimelineFilter>('all');
  const counts = $derived(countsOf(timeline.entries));
  /** The changes that fit the search and the chosen kind. */
  const shown = $derived(
    timeline.entries.filter(
      (entry) => passes(entry, filter) && fits(entry, query, t(KINDS[entry.event.kind].text)),
    ),
  );

  const dayFormat = $derived(
    new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
  );
  const timeFormat = $derived(
    new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  );

  /** The changes, a group per day. A change without a time stays with the one before it. */
  const days = $derived.by(() => {
    const groups: { day: string; entries: TimelineEntry[] }[] = [];

    for (const entry of shown) {
      const seconds = entry.event.atSeconds;
      const last = groups.at(-1);
      const day = seconds != null ? dayFormat.format(new Date(seconds * 1000)) : (last?.day ?? '');

      if (last && last.day === day) last.entries.push(entry);
      else groups.push({ day, entries: [entry] });
    }

    return groups;
  });

  let searchField = $state<HTMLInputElement>();
  let list = $state<HTMLDivElement>();

  $effect(() => searchField?.focus());

  // The newest changes are at the bottom: that is where the list starts.
  $effect(() => {
    void shown.length;
    if (timeline.loaded && list) list.scrollTop = list.scrollHeight;
  });

  function folderName(path: string): string {
    return path.split('/').filter(Boolean).pop() ?? path;
  }

  function isFile(kind: TimelineKind): boolean {
    return kind === 'fileCreated' || kind === 'fileChanged' || kind === 'fileDeleted';
  }

  /** A file's path in two parts: the folder, shown from the project on, and the name. */
  function pathParts(path: string, projectPath: string): { folder: string; name: string } {
    const inProject = path.startsWith(`${projectPath}/`)
      ? path.slice(projectPath.length + 1)
      : path;
    const cut = inProject.lastIndexOf('/') + 1;

    return { folder: inProject.slice(0, cut), name: inProject.slice(cut) };
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') timeline.close();
  }}
/>

<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) timeline.close();
  }}
>
  <div class="dialog" role="dialog" aria-modal="true" aria-label={title}>
    <header>
      <h2>{title}</h2>
      <button
        type="button"
        class="close"
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={() => timeline.close()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
        </svg>
      </button>
    </header>

    {#if timeline.loaded && timeline.entries.length === 0}
      <p class="note">{t('timeline.empty')}</p>
    {:else}
      <div class="tools">
        <input
          type="search"
          bind:this={searchField}
          bind:value={query}
          placeholder={t('timeline.search')}
          aria-label={t('timeline.search')}
        />
        <div class="filters" role="group" aria-label={t('timeline.filter_label')}>
          {#each TIMELINE_FILTERS as kind (kind)}
            {#if kind === 'all' || counts[kind] > 0}
              <button
                type="button"
                class:failed-filter={kind === 'failed'}
                aria-pressed={filter === kind}
                onclick={() => (filter = kind)}
              >
                {t(FILTER_TEXTS[kind])}
                <span class="count">{counts[kind]}</span>
              </button>
            {/if}
          {/each}
          <span class="shown" role="status">
            {t('timeline.count', { shown: `${shown.length}`, total: `${counts.all}` })}
          </span>
        </div>
      </div>
      {#if timeline.loaded && shown.length === 0}
        <p class="note">{t('timeline.no_match')}</p>
      {/if}
      <div class="list" bind:this={list}>
        {#each days as group (group.day)}
          {#if group.day !== ''}
            <h3>{group.day}</h3>
          {/if}
          <ol>
            {#each group.entries as entry, position (position)}
              {@const kind = KINDS[entry.event.kind]}
              {@const event = entry.event}
              {#if scope?.kind !== 'session' && entry.sessionId !== group.entries[position - 1]?.sessionId}
                <li class="by">
                  {#if scope?.kind === 'all'}
                    <span class="project">{folderName(entry.projectPath)}</span>
                  {/if}
                  <span class="session">{entry.sessionTitle ?? t('sessions.untitled')}</span>
                </li>
              {/if}
              <li class={kind.tone} class:failed={event.failed}>
                <time>
                  {event.atSeconds != null ? timeFormat.format(event.atSeconds * 1000) : ''}
                </time>
                <span class="node" aria-hidden="true"></span>
                <div class="card">
                  <span class="kind">{t(kind.text)}</span>
                  {#snippet subject()}
                    {#if isFile(event.kind)}
                      {@const parts = pathParts(event.subject, entry.projectPath)}
                      <span class="folder">{parts.folder}</span><span class="name">
                        {parts.name}
                      </span>
                    {:else}
                      <span class="name">{event.subject}</span>
                    {/if}
                  {/snippet}
                  {#if scope?.kind === 'session'}
                    <button
                      type="button"
                      class="subject"
                      title={event.subject}
                      onclick={() => onShowToolCall(event.toolId)}
                    >
                      {@render subject()}
                    </button>
                  {:else}
                    <span class="subject" title={event.subject}>{@render subject()}</span>
                  {/if}
                  {#if event.failed}
                    <span class="mark">{t('console.tool.failed')}</span>
                  {:else if event.kind === 'fileCreated' || event.kind === 'fileChanged'}
                    <span class="actions">
                      <button
                        type="button"
                        class="open"
                        title={t('file.open', { path: event.subject })}
                        aria-label={t('file.open', { path: event.subject })}
                        onclick={() => onOpenFile(event.subject, entry.projectPath)}
                      >
                        <svg
                          aria-hidden="true"
                          width="14"
                          height="14"
                          viewBox="0 0 14 14"
                          fill="none"
                        >
                          <path
                            d="M1.5 7s2-4 5.5-4 5.5 4 5.5 4-2 4-5.5 4S1.5 7 1.5 7z"
                            stroke="currentColor"
                          />
                          <circle cx="7" cy="7" r="1.6" stroke="currentColor" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        class="open"
                        title={t('editor.open')}
                        aria-label="{t('editor.open')}: {event.subject}"
                        onclick={() => onOpenInEditor(event.subject, entry.projectPath)}
                      >
                        <svg
                          aria-hidden="true"
                          width="14"
                          height="14"
                          viewBox="0 0 14 14"
                          fill="none"
                        >
                          <path
                            d="M8 2.5h3.5V6M11.5 2.5L6.5 7.5"
                            stroke="currentColor"
                            stroke-width="1.3"
                          />
                          <path d="M5.5 3.5h-3v8h8v-3" stroke="currentColor" stroke-width="1.3" />
                        </svg>
                      </button>
                    </span>
                  {/if}
                </div>
              </li>
            {/each}
          </ol>
        {/each}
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
    max-height: min(720px, calc(100vh - 48px));
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-secondary) 35%, transparent),
      0 24px 60px rgb(0 0 0 / 60%),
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
    overflow: hidden;
    font-size: 16px;
    font-weight: 700;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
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

  .list {
    padding: 4px 18px 18px;
    overflow-y: auto;
  }

  h3 {
    position: sticky;
    top: 0;
    z-index: 1;
    margin: 0;
    padding: 12px 0 8px 78px;
    font-size: 12px;
    font-weight: 600;
    color: var(--color-text-muted);
    background: var(--color-surface-panel);
  }

  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    --tone: var(--color-brand-secondary-end);

    position: relative;
    display: grid;
    grid-template-columns: 62px 16px minmax(0, 1fr);
    align-items: center;
    padding: 3px 0;
  }

  li.made {
    --tone: var(--color-feedback-success);
  }

  li.gone {
    --tone: var(--color-feedback-error);
  }

  li.sent {
    --tone: var(--color-brand-highlight);
  }

  /* The line the changes hang on: each row draws its piece, so it runs through the days. */
  li::before {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 69.5px;
    width: 1px;
    content: '';
    background: var(--color-surface-line-strong);
  }

  time {
    font-family: var(--font-code);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-faint);
  }

  .node {
    position: relative;
    justify-self: center;
    width: 9px;
    height: 9px;
    background: var(--color-surface-panel);
    border: 2px solid var(--tone);
    border-radius: 50%;
    box-shadow: 0 0 8px color-mix(in srgb, var(--tone) 70%, transparent);
  }

  .card {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 2px 10px;
    min-height: 34px;
    margin-left: 10px;
    padding: 4px 8px 4px 10px;
    background: color-mix(in srgb, var(--tone) 6%, transparent);
    border: 1px solid color-mix(in srgb, var(--tone) 22%, transparent);
    border-left: 2px solid var(--tone);
    border-radius: 7px;
    transition:
      background 160ms ease,
      border-color 160ms ease;
  }

  li:hover .card {
    background: color-mix(in srgb, var(--tone) 12%, transparent);
    border-color: color-mix(in srgb, var(--tone) 45%, transparent);
  }

  .kind {
    padding: 1px 8px;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--tone);
    white-space: nowrap;
    background: color-mix(in srgb, var(--tone) 14%, transparent);
    border-radius: 999px;
  }

  .subject {
    padding: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: 13px;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    background: none;
    border: 0;
  }

  .folder {
    color: var(--color-text-faint);
  }

  .name {
    color: var(--color-text-strong);
  }

  button.subject {
    cursor: pointer;
  }

  button.subject:hover .name {
    text-decoration: underline;
    text-decoration-color: var(--tone);
  }

  .failed .name,
  .failed .folder {
    color: var(--color-text-faint);
    text-decoration: line-through;
  }

  .mark {
    font-size: 12px;
    color: var(--color-feedback-error);
  }

  .actions {
    display: flex;
    gap: 2px;
  }

  .open {
    display: grid;
    place-items: center;
    width: 26px;
    height: 24px;
    padding: 0;
    color: var(--color-text-muted);
    background: none;
    border: 1px solid transparent;
    border-radius: 5px;
    cursor: pointer;
  }

  .open:hover {
    color: var(--color-text-strong);
    border-color: var(--tone);
  }

  .by {
    display: flex;
    gap: 8px;
    align-items: baseline;
    padding: 10px 0 2px 78px;
    font-size: 12px;
  }

  .project {
    font-family: var(--font-code);
    color: var(--color-brand-secondary-end);
  }

  .session {
    overflow: hidden;
    font-weight: 600;
    color: var(--color-text-normal);
    text-overflow: ellipsis;
    white-space: nowrap;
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
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .filters button {
    display: inline-flex;
    gap: 6px;
    align-items: center;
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

  .filters .failed-filter[aria-pressed='true'] {
    background: color-mix(in srgb, var(--color-feedback-error) 20%, transparent);
    border-color: var(--color-feedback-error);
  }

  .count {
    font-family: var(--font-code);
    font-size: 11px;
    color: var(--color-text-faint);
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

  @media (prefers-reduced-motion: reduce) {
    .dialog {
      animation: none;
    }
  }
</style>
