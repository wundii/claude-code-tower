<script lang="ts">
  // The branches and tags of a project as a tree (spec 0021, B1 to B8). A click narrows the
  // history to one, a double click goes to its commit.
  import { SvelteSet } from 'svelte/reactivity';
  import type { GitRef } from './bridge';
  import { branchRows, CLOSED_AT_FIRST } from './gitBranches';
  import { type GitLogState } from './gitLog.svelte';
  import { refName } from './gitMarks';
  import type { Translate } from './i18n';
  import PopupMenu from './PopupMenu.svelte';

  let { log, t }: { log: GitLogState; t: Translate } = $props();

  const GROUPS = {
    local: 'git_log.tree.local',
    remote: 'git_log.tree.remote',
    tag: 'git_log.tree.tags',
  } as const;

  let search = $state('');
  const closed = new SvelteSet(CLOSED_AT_FIRST);

  const refs = $derived(log.refs?.refs ?? []);
  const rows = $derived(branchRows(refs, closed, search));
  const current = $derived(refs.find((ref) => ref.current) ?? null);
  const head = $derived(log.refs?.head ?? null);

  function toggle(key: string) {
    if (!closed.delete(key)) closed.add(key);
  }

  function copy(text: string) {
    void navigator.clipboard.writeText(text);
  }

  function tip(ref: GitRef): string {
    const parts = [refName(ref)];
    if (ref.current) parts.push(t('git_log.tree.current'));
    if (ref.kind === 'local' && ref.upstream == null) parts.push(t('git_log.tree.no_upstream'));
    if (ref.ahead > 0) parts.push(t('git_log.tree.ahead', { count: `${ref.ahead}` }));
    if (ref.behind > 0) parts.push(t('git_log.tree.behind', { count: `${ref.behind}` }));

    return parts.join(' – ');
  }

  /** The second click of a double click must not take the filter of the first one away. */
  function onClick(event: MouseEvent, ref: GitRef) {
    if (event.detail <= 1) void log.toggleRef(ref.id);
  }
</script>

{#snippet line(ref: GitRef, name: string, depth: number)}
  <li class="entry" style:--depth={depth}>
    <button
      type="button"
      class="view-row ref"
      class:current={ref.current}
      title={tip(ref)}
      aria-label={tip(ref)}
      aria-pressed={log.filters.refs.includes(ref.id)}
      onclick={(event) => onClick(event, ref)}
      ondblclick={() => void log.jump(ref.commit)}
    >
      <span class="sign" aria-hidden="true">{ref.current ? '●' : ''}</span>
      <span class="grow">{name}</span>
      {#if ref.ahead > 0}<span class="distance">↑{ref.ahead}</span>{/if}
      {#if ref.behind > 0}<span class="distance">↓{ref.behind}</span>{/if}
    </button>
    <span class="more">
      <PopupMenu
        label={t('git_log.tree.menu', { name: refName(ref) })}
        items={[
          { label: t('git_log.copy_id'), run: () => copy(ref.commit) },
          { label: t('git_log.copy_name'), run: () => copy(refName(ref)) },
        ]}
      />
    </span>
  </li>
{/snippet}

<nav class="branches" aria-label={t('git_log.tree.label')}>
  <div class="search">
    <input
      type="search"
      placeholder={t('git_log.tree.search')}
      aria-label={t('git_log.tree.search')}
      bind:value={search}
    />
  </div>
  <ul>
    {#if search.trim() === '' && head !== null}
      <li>
        <button type="button" class="view-row group" onclick={() => void log.jump(head)}>
          <span class="grow">HEAD</span>
          <span class="where">{current?.name ?? head.slice(0, 7)}</span>
        </button>
      </li>
    {/if}
    {#each rows as row (row.key)}
      {#if row.kind === 'ref'}
        {@render line(row.ref, row.name, row.depth)}
      {:else}
        <li style:--depth={row.depth}>
          <button
            type="button"
            class="view-row {row.kind}"
            aria-expanded={search.trim() !== '' || !closed.has(row.key)}
            onclick={() => toggle(row.key)}
          >
            <svg class="chevron" aria-hidden="true" width="8" height="8" viewBox="0 0 8 8">
              <path d="M2 1l3.5 3L2 7" fill="none" stroke="currentColor" stroke-width="1.4" />
            </svg>
            <span class="grow">{row.kind === 'group' ? t(GROUPS[row.group]) : row.name}</span>
          </button>
        </li>
      {/if}
    {:else}
      {#if search.trim() !== ''}
        <li class="view-note">{t('git_log.tree.nothing')}</li>
      {/if}
    {/each}
  </ul>
</nav>

<style>
  .branches {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
  }

  .search {
    flex: none;
    padding: 8px;
  }

  input {
    box-sizing: border-box;
    width: 100%;
    height: 28px;
    padding: 0 10px;
    font: inherit;
    font-size: 12.5px;
    color: var(--color-text-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 7px;
  }

  ul {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: 0 8px 10px;
    overflow-y: auto;
    list-style: none;
  }

  li {
    padding-left: calc(var(--depth, 0) * 13px);
  }

  .entry {
    display: flex;
    gap: 2px;
    align-items: center;
  }

  .view-row {
    min-height: 26px;
    padding: 1px 6px;
    gap: 6px;
    font-size: 12px;
  }

  .ref {
    flex: 1;
    min-width: 0;
  }

  .ref[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) 22%, transparent);
    border-color: color-mix(in srgb, var(--color-brand-secondary) 70%, transparent);
  }

  .current {
    font-weight: 700;
    color: var(--color-text-strong);
  }

  .sign {
    flex: none;
    width: 8px;
    font-size: 9px;
    color: var(--color-brand-primary);
  }

  .group {
    margin-top: 4px;
    font-family: var(--font-text);
    font-weight: 600;
    color: var(--color-text-muted);
  }

  .folder {
    color: var(--color-text-muted);
  }

  .where {
    font-family: var(--font-code);
    font-weight: 400;
    color: var(--color-brand-secondary-end);
  }

  .distance {
    flex: none;
    font-size: 11px;
    color: var(--color-signal-working);
  }

  .chevron {
    flex: none;
    color: var(--color-text-faint);
    transition: transform 120ms ease-out;
  }

  [aria-expanded='true'] .chevron {
    transform: rotate(90deg);
  }

  .more {
    flex: none;
    opacity: 0;
  }

  .entry:hover .more,
  .entry:focus-within .more,
  .more:has(:global([aria-expanded='true'])) {
    opacity: 1;
  }
</style>
