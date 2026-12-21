<script lang="ts">
  // The files that differ in what is picked in the history, as a tree (spec 0021, C2).
  import Badge, { type BadgeTone } from './Badge.svelte';
  import FileIcon from './FileIcon.svelte';
  import type { CommitFile } from './bridge';
  import { fileTree, type TreeRow } from './fileTree';
  import GitLineCounts from './GitLineCounts.svelte';
  import type { Translate } from './i18n';
  import ListRow from './ListRow.svelte';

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

  const LETTER_TONES: Record<Look['tone'], BadgeTone> = {
    made: 'success',
    changed: 'info',
    moved: 'info',
    gone: 'danger',
  };
</script>

<ul>
  {#each rows as row (row.kind === 'folder' ? `folder ${row.path}` : row.file.path)}
    <li>
      {#if row.kind === 'folder'}
        <ListRow
          code
          depth={row.depth}
          class="folder"
          aria-expanded={!closed.includes(row.path)}
          onclick={() => toggle(row.path)}
        >
          <svg class="chevron" aria-hidden="true" width="8" height="8" viewBox="0 0 8 8">
            <path d="M2 1l3.5 3L2 7" fill="none" stroke="currentColor" stroke-width="1.4" />
          </svg>
          <span class="grow">{row.name}</span>
        </ListRow>
      {:else}
        {@const look = lookOf(row.file)}
        <ListRow
          code
          depth={row.depth}
          class="file {look.tone}"
          title="{row.file.path} – {look.text}"
          aria-current={row.file.path === current}
          onclick={() => onPick(row.file)}
        >
          <FileIcon name={row.name} />
          <span class="name grow">{row.name}</span>
          <span class="view-spoken">{look.text}</span>
          <GitLineCounts file={row.file} />
          <Badge letter tone={LETTER_TONES[look.tone]} aria-hidden="true">{look.letter}</Badge>
        </ListRow>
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

  ul :global(.folder) {
    color: var(--color-text-muted);
  }

  .chevron {
    flex: none;
    color: var(--color-text-faint);
    transition: transform var(--motion-fast) var(--ease);
  }

  :global(.folder[aria-expanded='true']) .chevron {
    transform: rotate(90deg);
  }

  ul :global(.made) {
    --tone: var(--color-feedback-success);
  }

  ul :global(.changed) {
    --tone: var(--color-signal-working);
  }

  ul :global(.moved) {
    --tone: var(--color-brand-secondary-end);
  }

  ul :global(.gone) {
    --tone: var(--color-feedback-error);
  }

  /* The name says in its colour what the mark at the end of the row says. */
  :global(.made) .name,
  :global(.changed) .name,
  :global(.moved) .name {
    color: var(--tone);
  }

  :global(.gone) .name {
    color: var(--color-feedback-error);
    text-decoration: line-through;
  }
</style>
