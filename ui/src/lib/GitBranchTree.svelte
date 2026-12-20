<script lang="ts">
  // The branches and tags of a project as a tree (spec 0021, B1 to B9, K1). A click narrows the
  // history to one, a double click goes to its commit.
  import { SvelteSet } from 'svelte/reactivity';
  import { BranchFavoritesState } from './branchFavorites.svelte';
  import type { GitRef } from './bridge';
  import { branchRows, CLOSED_AT_FIRST } from './gitBranches';
  import { type GitLogState } from './gitLog.svelte';
  import { refName } from './gitMarks';
  import type { GitRemoteState } from './gitRemote.svelte';
  import type { Translate } from './i18n';
  import PopupMenu, { type MenuItem } from './PopupMenu.svelte';

  let {
    log,
    remote,
    favorites = new BranchFavoritesState(),
    t,
  }: {
    log: GitLogState;
    remote: GitRemoteState;
    favorites?: BranchFavoritesState;
    t: Translate;
  } = $props();

  const GROUPS = {
    favorite: 'favorites.title',
    local: 'git_log.tree.local',
    remote: 'git_log.tree.remote',
    tag: 'git_log.tree.tags',
  } as const;

  /** The signs in the menu of a branch. */
  const ICONS = {
    favorite: 'M7 1.5l1.7 3.5 3.8.5-2.8 2.7.7 3.8L7 10.2 3.6 12l.7-3.8L1.5 5.5 5.3 5Z',
    pull: 'M7 1.5v7.5M3.8 6 7 9.2 10.2 6M2 12.5h10',
    push: 'M7 9.2V1.7M3.8 4.7 7 1.5l3.2 3.2M2 12.5h10',
    checkout: 'M1.5 7h8M6.3 3.8 9.5 7l-3.2 3.2M12.5 2v10',
    commit: 'M1 7h3.4M9.6 7H13M4.4 7a2.6 2.6 0 1 0 5.2 0 2.6 2.6 0 1 0-5.2 0',
    copy: 'M5 4.5h6.5a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1ZM9 4.5V2a1 1 0 0 0-1-1H2.5a1 1 0 0 0-1 1v6.5a1 1 0 0 0 1 1H5',
  };

  let search = $state('');
  const closed = new SvelteSet(CLOSED_AT_FIRST);

  const path = $derived(log.project?.path ?? '');
  const refs = $derived(log.refs?.refs ?? []);
  const rows = $derived(branchRows(refs, closed, search, favorites.of(path)));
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

  const busy = $derived(remote.running[path] !== undefined);
  /** The branch that is pulled or pushed right now. */
  const atWork = $derived.by(() => {
    const action = remote.running[path];
    return action === undefined || action.kind === 'fetch' ? null : action.branch;
  });
  const hasRemotes = $derived((log.refs?.remotes ?? []).length > 0);

  /** A pull asks the remote itself, so it is offered even if nothing is known to be new. */
  function canPull(ref: GitRef): boolean {
    return !busy && ref.upstream != null;
  }

  /** Commits of the branch are missing on the remote, or the branch is not there at all. */
  function hasToPush(ref: GitRef): boolean {
    // An upstream with another name is not where the branch is pushed to.
    const placed = ref.upstream?.endsWith(`/${ref.name}`) ?? false;

    return hasRemotes && (ref.ahead > 0 || !placed);
  }

  function canPush(ref: GitRef): boolean {
    return !busy && hasToPush(ref);
  }

  /** A branch of a remote is checked out as the local one of that name (K1). */
  function canCheckout(ref: GitRef): boolean {
    if (busy || ref.kind === 'tag') return false;
    const local =
      ref.kind === 'local'
        ? ref
        : refs.find((found) => found.kind === 'local' && found.name === ref.name);

    return !(local?.current ?? false);
  }

  function pull(ref: GitRef) {
    void remote.pull(path, ref.name, ref.current);
  }

  function push(ref: GitRef) {
    void remote.preparePush(path, ref.name);
  }

  /** What a click on the star does. */
  function favoriteText(ref: GitRef): string {
    return t(favorites.has(path, ref.id) ? 'git_log.tree.no_favorite' : 'git_log.tree.favorite');
  }

  function entriesOf(ref: GitRef): MenuItem[] {
    const branch = ref.name;
    const changes: MenuItem[] =
      ref.kind === 'local'
        ? [
            {
              label: t('git_log.remote.pull'),
              ariaLabel: t('git_log.remote.pull_branch', { branch }),
              icon: ICONS.pull,
              disabled: !canPull(ref),
              run: () => pull(ref),
            },
            {
              label: t('git_log.remote.push'),
              ariaLabel: t('git_log.remote.push_branch', { branch }),
              icon: ICONS.push,
              disabled: !canPush(ref),
              run: () => push(ref),
            },
          ]
        : [];

    const checkout: MenuItem[] =
      ref.kind === 'tag'
        ? []
        : [
            {
              label: t('git_log.remote.checkout'),
              ariaLabel: t('git_log.remote.checkout_branch', { branch: refName(ref) }),
              icon: ICONS.checkout,
              disabled: !canCheckout(ref),
              run: () => void remote.checkout(path, ref),
            },
          ];

    return [
      ...checkout,
      ...changes,
      {
        label: favoriteText(ref),
        icon: ICONS.favorite,
        run: () => favorites.toggle(path, ref.id),
      },
      { label: t('git_log.copy_id'), icon: ICONS.commit, run: () => copy(ref.commit) },
      { label: t('git_log.copy_name'), icon: ICONS.copy, run: () => copy(refName(ref)) },
    ];
  }

  /** The second click of a double click must not take the filter of the first one away. */
  function onClick(event: MouseEvent, ref: GitRef) {
    if (event.detail <= 1) void log.toggleRef(ref.id);
  }
</script>

{#snippet star(filled: boolean)}
  <svg class="star" aria-hidden="true" width="12" height="12" viewBox="0 0 14 14">
    <path
      d={ICONS.favorite}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      stroke-width="1.2"
      stroke-linejoin="round"
    />
  </svg>
{/snippet}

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
      {#if ref.kind === 'local' && ref.name === atWork}
        <span class="turning" aria-hidden="true"></span>
      {:else}
        <span class="sign" aria-hidden="true">{ref.current ? '●' : ''}</span>
      {/if}
      <span class="grow">{name}</span>
      {#if favorites.has(path, ref.id)}{@render star(true)}{/if}
      {#if ref.ahead > 0}<span class="distance">↑{ref.ahead}</span>{/if}
      {#if ref.behind > 0}<span class="distance">↓{ref.behind}</span>{/if}
    </button>
    <span class="quick">
      <button
        type="button"
        class:marked={favorites.has(path, ref.id)}
        title={favoriteText(ref)}
        aria-label="{favoriteText(ref)}: {refName(ref)}"
        onclick={() => favorites.toggle(path, ref.id)}
      >
        {@render star(favorites.has(path, ref.id))}
      </button>
      <!-- In the row only what has something to do; the menu offers both always. -->
      {#if ref.kind === 'local' && ref.upstream != null && ref.behind > 0}
        <button
          type="button"
          title={t('git_log.remote.pull_branch', { branch: ref.name })}
          aria-label={t('git_log.remote.pull_branch', { branch: ref.name })}
          disabled={!canPull(ref)}
          onclick={() => pull(ref)}
        >
          ↓
        </button>
      {/if}
      {#if ref.kind === 'local' && hasToPush(ref)}
        <button
          type="button"
          title={t('git_log.remote.push_branch', { branch: ref.name })}
          aria-label={t('git_log.remote.push_branch', { branch: ref.name })}
          disabled={!canPush(ref)}
          onclick={() => push(ref)}
        >
          ↑
        </button>
      {/if}
    </span>
    <span class="more">
      <PopupMenu label={t('git_log.tree.menu', { name: refName(ref) })} items={entriesOf(ref)} />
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
    padding: var(--space-8);
  }

  input {
    box-sizing: border-box;
    width: 100%;
    height: 28px;
    padding: 0 var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  ul {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: 0 var(--space-8) var(--space-10);
    overflow-y: auto;
    list-style: none;
  }

  li {
    padding-left: calc(var(--depth, 0) * 13px);
  }

  /* Over the end of the row while the pointer or the focus is on it. */
  .quick {
    position: absolute;
    right: 30px;
    display: flex;
    gap: var(--space-2);
    background: var(--color-surface-raised);
    border-radius: var(--radius-md);
    opacity: 0;
  }

  .quick button {
    width: 24px;
    height: 22px;
    padding: 0;
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-normal);
    background: none;
    border: 0;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .quick button:has(.star) {
    display: grid;
    place-items: center;
  }

  .ref .star,
  .quick .marked {
    flex: none;
    color: var(--color-brand-highlight);
  }

  .quick button:hover:not(:disabled) {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  .quick button:disabled {
    cursor: not-allowed;
    opacity: var(--opacity-disabled);
  }

  .entry {
    position: relative;
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }

  .view-row {
    min-height: 26px;
    padding: 1px var(--space-6);
    gap: var(--space-6);
    font-size: var(--font-size-sm);
  }

  .ref {
    flex: 1;
    min-width: 0;
  }

  .ref[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
    border-color: color-mix(in srgb, var(--color-brand-secondary) var(--tint-strong), transparent);
  }

  .current {
    font-weight: var(--font-weight-bold);
    color: var(--color-text-strong);
  }

  .sign {
    flex: none;
    width: 8px;
    font-size: var(--font-size-xs);
    color: var(--color-brand-primary);
  }

  .turning {
    flex: none;
    box-sizing: border-box;
    width: 10px;
    height: 10px;
    margin: 0 -1px;
    border: 2px solid var(--color-surface-line-strong);
    border-top-color: var(--color-brand-primary);
    border-radius: var(--radius-full);
    animation: turn var(--motion-pulse) linear infinite;
  }

  @keyframes turn {
    to {
      transform: rotate(1turn);
    }
  }

  .group {
    margin-top: var(--space-4);
    font-family: var(--font-text);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .folder {
    color: var(--color-text-muted);
  }

  .where {
    font-family: var(--font-code);
    font-weight: var(--font-weight-normal);
    color: var(--color-brand-secondary-end);
  }

  .distance {
    flex: none;
    font-size: var(--font-size-xs);
    color: var(--color-signal-working);
  }

  .chevron {
    flex: none;
    color: var(--color-text-faint);
    transition: transform var(--motion-fast) var(--ease);
  }

  [aria-expanded='true'] .chevron {
    transform: rotate(90deg);
  }

  .more {
    flex: none;
    opacity: 0;
  }

  .entry:hover .quick,
  .entry:focus-within .quick,
  .entry:hover .more,
  .entry:focus-within .more,
  .more:has(:global([aria-expanded='true'])) {
    opacity: 1;
  }
</style>
