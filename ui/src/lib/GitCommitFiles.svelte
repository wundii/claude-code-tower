<script lang="ts">
  // The files that differ in what is picked in the history, as a tree (spec 0021, C2).
  import FileIcon from './FileIcon.svelte';
  import type { CommitFile } from './bridge';
  import { fileTree, type TreeRow } from './fileTree';
  import GitLineCounts from './GitLineCounts.svelte';
  import type { Translate } from './i18n';

  let {
    files,
    current = null,
    onPick,
    t,
  }: {
    files: CommitFile[];
    /** The path of the file that is shown. */
    current?: string | null;
    onPick: (file: CommitFile) => void;
    t: Translate;
  } = $props();

  // A new list on each change: a `SvelteSet` that is run through stopped telling about
  // changes after a few clicks in Tower's window, and the tree no longer opened or closed.
  let closed = $state.raw<string[]>([]);
  const tree = $derived(fileTree(files, (file) => file.path));
  /** The rows outside closed folders. */
  const rows = $derived(tree.filter((row) => !hidden(row)));

  function toggle(path: string) {
    closed = closed.includes(path) ? closed.filter((folder) => folder !== path) : [...closed, path];
  }

  function hidden(row: TreeRow<CommitFile>): boolean {
    const path = row.kind === 'folder' ? row.path.slice(0, -1) : row.file.path;

    return closed.some((folder) => path.startsWith(folder) && path !== folder.slice(0, -1));
  }

  type Look = { tone: 'made' | 'changed' | 'gone' | 'moved'; letter: string; text: string };

  function lookOf(file: CommitFile): Look {
    if (file.before != null) {
      const text = t('git_log.detail.renamed', { path: file.before });
      return { tone: 'moved', letter: 'R', text };
    }
    if (file.state === 'added') {
      return { tone: 'made', letter: 'N', text: t('files.action.created') };
    }
    if (file.state === 'deleted') {
      return { tone: 'gone', letter: 'D', text: t('files.action.deleted') };
    }
    return { tone: 'changed', letter: 'M', text: t('files.action.changed') };
  }
</script>

<ul>
  {#each rows as row (row.kind === 'folder' ? `folder ${row.path}` : row.file.path)}
    <li style:--depth={row.depth}>
      {#if row.kind === 'folder'}
        <button
          type="button"
          class="view-row folder"
          aria-expanded={!closed.includes(row.path)}
          onclick={() => toggle(row.path)}
        >
          <svg class="chevron" aria-hidden="true" width="8" height="8" viewBox="0 0 8 8">
            <path d="M2 1l3.5 3L2 7" fill="none" stroke="currentColor" stroke-width="1.4" />
          </svg>
          <span class="grow">{row.name}</span>
        </button>
      {:else}
        {@const look = lookOf(row.file)}
        <button
          type="button"
          class="view-row file {look.tone}"
          title="{row.file.path} – {look.text}"
          aria-current={row.file.path === current}
          onclick={() => onPick(row.file)}
        >
          <FileIcon name={row.name} />
          <span class="name grow">{row.name}</span>
          <span class="view-spoken">{look.text}</span>
          <GitLineCounts file={row.file} />
          <span class="letter" aria-hidden="true">{look.letter}</span>
        </button>
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    padding-left: calc(var(--depth, 0) * 14px);
  }

  .view-row {
    min-height: 26px;
    font-size: var(--font-size-sm);
  }

  .folder {
    color: var(--color-text-muted);
  }

  .chevron {
    flex: none;
    color: var(--color-text-faint);
    transition: transform var(--motion-fast) var(--ease);
  }

  .folder[aria-expanded='true'] .chevron {
    transform: rotate(90deg);
  }

  .made {
    --tone: var(--color-feedback-success);
  }

  .changed {
    --tone: var(--color-signal-working);
  }

  .moved {
    --tone: var(--color-brand-secondary-end);
  }

  .gone {
    --tone: var(--color-feedback-error);
  }

  .letter {
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-bold);
    color: var(--tone);
    background: color-mix(in srgb, var(--tone) var(--tint-soft), transparent);
    border-radius: var(--radius-sm);
  }

  /* The name says in its colour what the mark at the end of the row says. */
  .made .name,
  .changed .name,
  .moved .name {
    color: var(--tone);
  }

  .gone .name {
    color: var(--color-feedback-error);
    text-decoration: line-through;
  }
</style>
