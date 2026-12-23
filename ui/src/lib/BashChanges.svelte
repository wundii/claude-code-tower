<script lang="ts">
  // The files that changed while a Bash command ran, below its line (spec 0003, BD1 to BD9).
  // A line leads from the command to them. Of a long diff only the start is drawn at first,
  // and each only once it comes into sight: a long conversation has hundreds of them.
  import type { BashChanges, FileChange } from './bridge';
  import DiffView from './DiffView.svelte';
  import { diffLines, firstLines, heightOf } from './diffLines';
  import type { Translate } from './i18n';
  import { whenInSight } from './inSight';
  import { amongChange, placeOfChange, type LinePlace } from './linePlace';
  import { changedLines } from './sessionSearch';
  import { pathInProject } from './timelineKinds';

  let {
    changes,
    projectPath,
    query = '',
    t,
    onOpenFile,
  }: {
    changes: BashChanges;
    projectPath: string;
    /** The text the search stands at here. What holds it is opened and stays so. */
    query?: string;
    t: Translate;
    /** Shows the file in the viewer, at these lines if given. */
    onOpenFile: (path: string, place?: LinePlace | null) => void;
  } = $props();

  /** How many files are drawn at first. */
  const FIRST_FILES = 5;
  /** How many lines of a diff are drawn at first. */
  const FIRST_LINES = 10;
  /** So many lines more are drawn at once rather than hidden behind a button. */
  const FEW_LINES = 4;

  const SIGNS: Record<FileChange, string> = { created: '+', edited: '~', deleted: '−' };

  let allFiles = $state(false);
  /** The files the user opened or closed, by path. */
  let opened = $state<Record<string, boolean>>({});
  /** The files whose diff has been in sight, by path. */
  let seen = $state<Record<string, boolean>>({});

  const files = $derived(
    (allFiles ? changes.files : changes.files.slice(0, FIRST_FILES)).map((file) => {
      const rows = file.diff ? (diffLines(file.diff)?.rows ?? []) : [];
      const count = rows.filter((row) => row.kind !== 'section').length;
      // What was in a deleted file is seldom of interest.
      const first = file.change === 'deleted' ? 0 : FIRST_LINES;
      const short = first > 0 && count <= first + FEW_LINES;

      return {
        ...file,
        rows,
        count,
        first,
        short,
        shownPath: pathInProject(file.path, projectPath),
      };
    }),
  );
  const hidden = $derived(changes.files.length - files.length);

  $effect(() => {
    const wanted = query.toLowerCase();
    if (wanted.trim() === '') return;

    changes.files.forEach((file, index) => {
      const hits = changedLines(file).map((line) => line.toLowerCase().includes(wanted));
      const drawn = file.change === 'deleted' ? 0 : FIRST_LINES;
      const inPath = pathInProject(file.path, projectPath).toLowerCase().includes(wanted);

      if (index >= FIRST_FILES && (inPath || hits.includes(true))) allFiles = true;
      if (hits.includes(true)) seen[file.path] = true;
      if (hits.includes(true, drawn)) opened[file.path] = true;
    });
  });
</script>

<ul class="changes">
  {#each files as file (file.path)}
    {@const whole = file.short || opened[file.path] === true}
    <li class={file.change}>
      <div class="head">
        <span class="sign" aria-hidden="true">{SIGNS[file.change]}</span>
        {#if file.change === 'deleted'}
          <span class="path">{file.shownPath}</span>
        {:else}
          <button
            class="path"
            type="button"
            title={t('file.open', { path: file.path })}
            onclick={() => onOpenFile(file.path, placeOfChange(file.rows))}
          >
            {file.shownPath}
          </button>
        {/if}
        <span class="what">{t(`console.changes.${file.change}`)}</span>
        {#if file.diff}
          <span class="counts">
            {#if file.added > 0}<span class="added">+{file.added}</span>{/if}
            {#if file.removed > 0}<span class="removed">−{file.removed}</span>{/if}
          </span>
        {:else}
          <span class="none">{t('console.changes.no_diff')}</span>
        {/if}
      </div>
      {#if file.diff && (whole || file.first > 0)}
        {@const most = whole ? undefined : file.first}
        <div
          class="lines"
          style:min-height="{heightOf(firstLines(file.rows, most))}px"
          use:whenInSight={() => (seen[file.path] = true)}
        >
          {#if seen[file.path]}
            <DiffView
              diff={file.diff}
              language={file.language}
              {most}
              onPlace={file.change === 'deleted'
                ? undefined
                : (place) => onOpenFile(file.path, amongChange(file.rows, place))}
              {t}
            />
          {/if}
        </div>
      {/if}
      {#if file.diff && !file.short}
        <button
          class="more"
          type="button"
          aria-expanded={whole}
          onclick={() => (opened[file.path] = !whole)}
        >
          {whole
            ? t('console.changes.fewer_lines')
            : t('console.changes.all_lines', { count: `${file.count}` })}
        </button>
      {/if}
    </li>
  {/each}
  {#if hidden > 0}
    <li class="rest">
      <button class="more" type="button" onclick={() => (allFiles = true)}>
        {t('console.changes.more_files', { count: `${hidden}` })}
      </button>
    </li>
  {:else if changes.more > 0}
    <li class="rest">{t('console.changes.not_named', { count: `${changes.more}` })}</li>
  {/if}
</ul>

<style>
  /* Hangs on the line of the command: a stem down from it and a branch to every file. */
  .changes {
    --branch: var(--color-surface-line-strong);

    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    margin: -6px 0 0 var(--space-16);
    padding: var(--space-6) 0 0;
    list-style: none;
  }

  li {
    --tone: var(--color-brand-highlight);

    position: relative;
    min-width: 0;
    margin-left: var(--space-16);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-md);
  }

  li.created {
    --tone: var(--color-feedback-success);
  }

  li.deleted {
    --tone: var(--color-feedback-error);
  }

  li::before {
    position: absolute;
    top: -7px;
    left: -19px;
    width: 18px;
    height: 23px;
    content: '';
    border: solid var(--branch);
    border-width: 0 0 1px 1px;
    border-bottom-left-radius: var(--radius-md);
  }

  li:not(:last-child)::after {
    position: absolute;
    top: 0;
    bottom: -1px;
    left: -19px;
    content: '';
    border-left: 1px solid var(--branch);
  }

  .head {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-height: 30px;
    padding: 0 var(--space-12);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    white-space: nowrap;
  }

  .sign {
    flex: none;
    width: 1ch;
    font-weight: var(--font-weight-bold);
    color: var(--tone);
  }

  .path {
    min-width: 0;
    overflow: hidden;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
  }

  button {
    padding: 0;
    font: inherit;
    text-align: left;
    cursor: pointer;
    background: none;
    border: 0;
  }

  button.path:hover {
    text-decoration: underline;
  }

  .what {
    flex: none;
    color: var(--tone);
  }

  .counts {
    display: flex;
    flex: none;
    gap: var(--space-8);
    margin-left: auto;
  }

  .added {
    color: var(--color-feedback-success);
  }

  .removed {
    color: var(--color-feedback-error);
  }

  .none {
    min-width: 0;
    overflow: hidden;
    color: var(--color-text-faint);
    text-overflow: ellipsis;
  }

  .lines {
    overflow-x: auto;
    background: var(--color-editor-background);
    border-top: 1px solid var(--color-surface-line);
  }

  li:not(:has(.more)) .lines {
    border-radius: 0 0 var(--radius-md) var(--radius-md);
  }

  .more {
    display: block;
    width: 100%;
    padding: var(--space-6) var(--space-12);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    border-top: 1px solid var(--color-surface-line);
  }

  .more:hover {
    color: var(--color-text-strong);
  }

  .rest {
    padding: var(--space-6) var(--space-12);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .rest:has(.more) {
    padding: 0;
  }

  .rest .more {
    border-top: 0;
  }
</style>
