<script lang="ts">
  // The Git log of a project, in place of the console (spec 0021): its branches on the left,
  // the history in the middle, what is picked in it on the right.
  import type { Locale, MergeRequestMark } from './bridge';
  import GitBranchTree from './GitBranchTree.svelte';
  import GitCommitDetail from './GitCommitDetail.svelte';
  import GitDiff from './GitDiff.svelte';
  import GitFilterBar from './GitFilterBar.svelte';
  import GitHistory from './GitHistory.svelte';
  import type { GitLogState } from './gitLog.svelte';
  import { DETAIL_MAX, DETAIL_MIN, GitLogWidths, TREE_MAX, TREE_MIN } from './gitLogWidths.svelte';
  import GitRemoteBar from './GitRemoteBar.svelte';
  import type { BranchFavoritesState } from './branchFavorites.svelte';
  import type { GitRemoteState } from './gitRemote.svelte';
  import type { Translate } from './i18n';
  import { KeptSwitch } from './keptSwitch.svelte';
  import { MOTION_MEDIUM, slideFromRight } from './motion';
  import Splitter from './Splitter.svelte';

  let {
    log,
    remote,
    favorites,
    widths = new GitLogWidths(),
    split = new KeptSwitch('git-log-split', false),
    locale,
    t,
    onOpenFile,
    requests = [],
    onOpenReview,
    covered = false,
  }: {
    log: GitLogState;
    /** Fetches, pulls and pushes. */
    remote: GitRemoteState;
    /** The branches the user marked. */
    favorites?: BranchFavoritesState;
    widths?: GitLogWidths;
    /** On while a diff stands side by side. */
    split?: KeptSwitch;
    locale: Locale;
    t: Translate;
    onOpenFile: (path: string, projectPath: string | null) => void;
    /** The open merge requests of the project, marked in the history (spec 0027, O3, O4). */
    requests?: MergeRequestMark[];
    /** Opens the review of a merge request over the log (O5). */
    onOpenReview?: (number: number) => void;
    /** Something lies over the log and has Escape for itself. */
    covered?: boolean;
  } = $props();

  /** Below this width the branches stand aside (A3). */
  const NARROW = 1000;
  /** The history never gets narrower than this. */
  const HISTORY_MIN = 340;

  let columns = $state<HTMLDivElement>();
  let middle = $state<HTMLDivElement>();
  let width = $state(0);
  let middleWidth = $state(0);
  let backButton = $state<HTMLButtonElement>();
  let treeWanted = $state(false);

  const narrow = $derived(width > 0 && width < NARROW);
  const treeShown = $derived(!narrow || treeWanted);

  // See FileViewer: the browser must not scroll to what still slides in.
  $effect(() => backButton?.focus({ preventScroll: true }));

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || covered) return;
    // A dialog above the log has Escape for itself.
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;

    event.stopPropagation();
    if (log.open !== null) log.closeDiff();
    else log.close();
  }
</script>

<!-- On the document, so that Escape does not reach what lies under the log, which listens at
     the window. A menu in the log keeps it to itself. -->
<svelte:document onkeydown={onKeydown} />

<section class="log" aria-label={t('git_log.title')}>
  <!-- What lies under an open diff is out of reach. -->
  <header inert={log.open !== null}>
    <button type="button" class="back" bind:this={backButton} onclick={() => log.close()}>
      <svg aria-hidden="true" width="7" height="12" viewBox="0 0 7 12" fill="none">
        <path d="M6 1L1 6l5 5" stroke="currentColor" stroke-width="1.6" />
      </svg>
      {t('console.tool.back')}
    </button>
    <h2>{t('git_log.title')}</h2>
    <span class="project">{log.project?.name}</span>
    {#if narrow && log.refs !== null}
      <button
        type="button"
        class="view-chip"
        aria-pressed={treeWanted}
        onclick={() => (treeWanted = !treeWanted)}
      >
        {t('git_log.tree.label')}
      </button>
    {/if}
    {#if log.refs !== null}<GitRemoteBar {log} {remote} {locale} {t} />{/if}
  </header>

  {#if log.opening}
    <div class="view-progress"></div>
    <p class="view-note" role="status">{t('git_log.reading')}</p>
  {:else if log.refs === null}
    <p class="view-note">{t('git_log.failed')}</p>
  {:else}
    <div class="columns" inert={log.open !== null} bind:this={columns} bind:clientWidth={width}>
      {#if treeShown}
        <div class="tree" style:width="{widths.tree.width}px">
          <GitBranchTree {log} {remote} {favorites} {t} />
        </div>
        <Splitter
          width={widths.tree.width}
          min={TREE_MIN}
          max={TREE_MAX}
          label={t('git_log.resize_tree')}
          origin={() => columns?.getBoundingClientRect().left ?? 0}
          onResize={(to) => widths.tree.resize(to)}
        />
      {/if}
      <div
        class="middle"
        style:min-width="{HISTORY_MIN}px"
        bind:this={middle}
        bind:clientWidth={middleWidth}
      >
        <GitFilterBar {log} {locale} {t} />
        <GitHistory {log} {requests} {locale} {t} />
      </div>
      <!-- The line changes the history, whose room is what the details leave. -->
      <Splitter
        width={middleWidth}
        min={Math.max(HISTORY_MIN, middleWidth + widths.detail.width - DETAIL_MAX)}
        max={middleWidth + widths.detail.width - DETAIL_MIN}
        label={t('git_log.resize_detail')}
        origin={() => middle?.getBoundingClientRect().left ?? 0}
        onResize={(to) => widths.detail.resize(middleWidth + widths.detail.width - to)}
      />
      <div class="right" style:width="{widths.detail.width}px">
        <GitCommitDetail {log} {requests} {locale} {t} {onOpenReview} />
      </div>
    </div>
  {/if}
  {#if log.open !== null}
    <div class="over" transition:slideFromRight={{ duration: MOTION_MEDIUM }}>
      <GitDiff
        open={log.open}
        files={log.files ?? []}
        {widths}
        {split}
        {locale}
        {t}
        onPick={(file) => void log.openDiff(file)}
        onOpenFile={(file) =>
          onOpenFile(`${log.refs?.root}/${file.path}`, log.project?.path ?? null)}
        onClose={() => log.closeDiff()}
      />
    </div>
  {/if}
</section>

<style>
  .log {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    /* A diff waits at the right edge until it slides in. */
    overflow: hidden;
    background: var(--color-surface-ink);
  }

  .over {
    position: absolute;
    inset: 0;
    z-index: 5;
  }

  header {
    flex: none;
    display: flex;
    gap: var(--space-12);
    align-items: center;
    min-height: 44px;
    padding: 0 var(--space-16);
    background: var(--color-surface-panel);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .back {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    height: 28px;
    padding: 0 var(--space-12);
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .back:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-primary);
  }

  h2 {
    margin: 0;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-bold);
    color: var(--color-text-strong);
  }

  .project {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .columns {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  .tree {
    flex: none;
    min-height: 0;
  }

  .middle {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .right {
    flex: 0 1 auto;
    min-width: 200px;
    min-height: 0;
  }
</style>
