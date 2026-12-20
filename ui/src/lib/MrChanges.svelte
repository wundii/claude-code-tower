<script lang="ts">
  // The changes of a merge request (spec 0027, D1 to D9, C2): on the left the changed files
  // as a tree with their mark "seen", generated ones folded at the end; on the right the diff
  // of the picked file against the merge base, the reviewed head or the commit's parent, over
  // the whole file, coloured like the file viewer.
  import Checkbox from './Checkbox.svelte';
  import { keptDialogLayout } from './dialogLayout.svelte';
  import type { DraftInReview, LineRef, Locale, ReviewFile } from './bridge';
  import { diffLines, indexOfLine, sameLine, type LineAt } from './diffLines';
  import DiffView from './DiffView.svelte';
  import FileIcon from './FileIcon.svelte';
  import { fileTree } from './fileTree';
  import type { Translate } from './i18n';
  import MrCommentBox from './MrCommentBox.svelte';
  import MrDiscussion from './MrDiscussion.svelte';
  import MrDraftComment from './MrDraftComment.svelte';
  import type { MrReviewState } from './mrReview.svelte';
  import Segments from './Segments.svelte';
  import Splitter from './Splitter.svelte';
  import { VIEW_LIST_MAX, VIEW_LIST_MIN, ViewListWidthState } from './viewListWidth.svelte';

  let {
    state: review,
    locale,
    t,
  }: { state: MrReviewState; locale: Locale; t: Translate } = $props();

  /** The lines a new comment is written on (K1), from the first to the last. */
  let composer = $state<{ from: LineAt; to: LineAt } | null>(null);
  /** A comment of the draft whose line is gone, waiting for lines to be set at (K5). */
  let moving = $state<DraftInReview | null>(null);

  // A comment being written belongs to its file.
  $effect.pre(() => {
    void review.file?.path;
    composer = null;
    moving = null;
  });

  function at(line: LineRef): LineAt {
    return { oldLine: line.oldLine ?? null, newLine: line.newLine ?? null };
  }

  const placedDiscussions = $derived(
    review.fileDiscussions.filter((shown) => !shown.outdated && shown.line),
  );
  const placedDraft = $derived(review.fileDraft.filter((kept) => !kept.gone && kept.comment.place));
  /** What stands above the diff: discussions and comments whose lines are gone (I4, K5). */
  const outdated = $derived(review.fileDiscussions.filter((shown) => shown.outdated));
  const gone = $derived(review.fileDraft.filter((kept) => kept.gone));

  function discussionsAt(line: LineAt) {
    return placedDiscussions.filter((shown) => shown.line && sameLine(at(shown.line), line));
  }

  function draftAt(line: LineAt) {
    return placedDraft.filter(
      (kept) => kept.comment.place && sameLine(at(kept.comment.place.line), line),
    );
  }

  function hasBelow(line: LineAt): boolean {
    return (
      (composer !== null && sameLine(composer.to, line)) ||
      discussionsAt(line).length > 0 ||
      draftAt(line).length > 0
    );
  }

  function onPick(from: LineAt, to: LineAt) {
    const start = sameLine(from, to) ? null : from;
    if (moving) {
      const place = review.placeFor(to, start);
      if (place) void review.saveDraft({ ...moving.comment, place });
      moving = null;
      return;
    }
    composer = { from, to };
  }

  /** The code of the picked lines in the new state, for a suggestion (K2). */
  function suggestion(): string | null {
    const diff = review.diff?.diff.diff;
    if (!composer || !diff) return null;
    const rows = diffLines(diff)?.rows ?? [];
    const ends = [indexOfLine(rows, composer.from), indexOfLine(rows, composer.to)];
    if (ends.some((end) => end < 0)) return null;
    const [first, last] = ends.sort((one, other) => one - other) as [number, number];
    const code = rows
      .slice(first, last + 1)
      .flatMap((row) => (row.kind === 'added' || row.kind === 'same' ? [row.text] : []));
    return code.length > 0 ? code.join('\n') : null;
  }

  function placeOfComposer() {
    if (!composer) return null;
    return review.placeFor(
      composer.to,
      sameLine(composer.from, composer.to) ? null : composer.from,
    );
  }

  async function draftComment(body: string) {
    const place = placeOfComposer();
    if (place && (await review.saveDraft({ id: '', body, place }))) composer = null;
  }

  async function sendComment(body: string) {
    const place = placeOfComposer();
    if (place && (await review.sendComment({ id: '', body, place }))) composer = null;
  }

  let showGenerated = $state(false);
  let columns = $state<HTMLDivElement>();
  /** The tree of the files has a width of its own, kept over a restart. */
  const treeWidth = new ViewListWidthState(keptDialogLayout(), 'mr-tree-width', 300);
  let scroller = $state<HTMLDivElement>();

  const files = $derived(review.listed);
  const reviewedHead = $derived(review.review?.reviewedHead ?? null);
  /** The user's own merge request: nothing to mark as seen (E1). */
  const own = $derived(review.review?.review.kind === 'author');
  const written = $derived(
    fileTree(
      files.filter((file) => !file.generated),
      (file) => file.path,
    ),
  );
  const generated = $derived(
    fileTree(
      files.filter((file) => file.generated),
      (file) => file.path,
    ),
  );

  /** The picked file in sight when it comes from a key. */
  $effect(() => {
    const path = review.file?.path;
    if (!path) return;
    document
      .querySelector(`[data-review-file="${CSS.escape(path)}"]`)
      ?.scrollIntoView?.({ block: 'nearest' });
  });

  /** The first rows of each change in the diff, top to bottom. */
  function changeStarts(): HTMLElement[] {
    if (!scroller) return [];
    const rows = [...scroller.querySelectorAll<HTMLElement>('.line, .pair, .fold, .section')];
    const changed = (row: HTMLElement | undefined) =>
      row !== undefined &&
      (row.matches('.added, .removed') || row.querySelector('.added, .removed') !== null);
    return rows.filter((row, at) => changed(row) && !changed(rows[at - 1]));
  }

  /** `N` and `Shift+N` (D7): the next or the previous change comes to the top. */
  function jump(by: 1 | -1) {
    if (!scroller) return;
    const top = scroller.getBoundingClientRect().top;
    const starts = changeStarts();
    const places = starts.map((row) => row.getBoundingClientRect().top - top);
    const target =
      by === 1
        ? starts[places.findIndex((place) => place > 8)]
        : [...starts].reverse()[[...places].reverse().findIndex((place) => place < -8)];
    target?.scrollIntoView?.({ block: 'start' });
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, [contenteditable="true"]'))
      return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    const key = event.key.toLowerCase();
    if (key === 'n') jump(event.shiftKey ? -1 : 1);
    else if (key === 'j' && !event.shiftKey) void review.step(1);
    else if (key === 'k' && !event.shiftKey) void review.step(-1);
    else if (key === 'g' && !event.shiftKey && !own) void review.seeAndGoOn();
    else return;
    event.preventDefault();
  }

  /** Arrow up or down on a marked file of the tree marks the file above or below it. */
  async function onTreeKeydown(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (!(event.target instanceof Element) || !event.target.closest('[data-review-file]')) return;
    event.preventDefault();
    await review.step(event.key === 'ArrowDown' ? 1 : -1);
    const path = review.file?.path;
    if (path == null || !columns) return;
    const row = [...columns.querySelectorAll<HTMLElement>('[data-review-file]')].find(
      (button) => button.dataset.reviewFile === path,
    );
    row?.focus();
    row?.scrollIntoView?.({ block: 'nearest' });
  }

  function facts(file: ReviewFile): string {
    if (file.change === 'renamed' && file.oldPath) {
      return t('mr.change.renamed', { path: file.oldPath });
    }
    if (file.change === 'added') return t('mr.change.added');
    if (file.change === 'removed') return t('mr.change.removed');
    return '';
  }
</script>

<svelte:document onkeydown={onKeydown} />

{#snippet below(line: LineAt)}
  {#each discussionsAt(line) as shown (shown.discussion.id)}
    <MrDiscussion {shown} state={review} {locale} {t} />
  {/each}
  {#each draftAt(line) as kept (kept.comment.id)}
    <MrDraftComment {kept} state={review} {t} />
  {/each}
  {#if composer && sameLine(composer.to, line)}
    <div class="composer">
      <MrCommentBox
        suggestion={suggestion()}
        writing={review.writing}
        onDraft={(body) => void draftComment(body)}
        onSend={(body) => void sendComment(body)}
        onCancel={() => (composer = null)}
        {t}
      />
    </div>
  {/if}
{/snippet}

{#snippet tree(rows: ReturnType<typeof fileTree<ReviewFile>>)}
  {#each rows as row (row.kind === 'folder' ? `folder ${row.path}` : row.file.path)}
    <li style:padding-left="{row.depth * 14}px" class:file={row.kind === 'file'}>
      {#if row.kind === 'folder'}
        <span class="folder">{row.name}/</span>
      {:else}
        {@const fact = facts(row.file)}
        <button
          type="button"
          class="view-row"
          data-review-file={row.file.path}
          aria-current={review.file?.path === row.file.path}
          title={fact ? `${row.file.path} · ${fact}` : row.file.path}
          onclick={() => void review.pick(row.file)}
        >
          <FileIcon name={row.name} />
          <span class="grow" class:gone={row.file.change === 'removed'}>{row.name}</span>
          {#if row.file.newSinceReview && !review.commit}
            <span
              class="fresh"
              role="img"
              title={t('mr.new_since_review')}
              aria-label={t('mr.new_since_review')}
            ></span>
          {/if}
          {#if row.file.added === null}
            <span class="binary">{t('mr.change.binary')}</span>
          {:else}
            <span class="added">+{row.file.added}</span>
            <span class="removed">−{row.file.removed}</span>
          {/if}
        </button>
        {#if !review.commit && !own}
          <Checkbox
            tone="success"
            checked={row.file.seen}
            label={t('mr.seen_file', { path: row.file.path })}
            onChange={(seen) => void review.markSeen(row.file, seen)}
          />
        {/if}
      {/if}
    </li>
  {/each}
{/snippet}

<div class="view-columns changes" bind:this={columns}>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <ul
    class="view-list files"
    style:width="{treeWidth.width}px"
    aria-label={t('mr.changes.files')}
    onkeydown={(event) => void onTreeKeydown(event)}
  >
    {#if review.commit}
      <li class="commit">
        <span>
          {t('mr.commit.showing', {
            id: review.commit.id.slice(0, 8),
            subject: review.commit.subject,
          })}
        </span>
        <button type="button" class="view-button" onclick={() => void review.showCommit(null)}>
          {t('mr.commit.all')}
        </button>
      </li>
    {:else if reviewedHead}
      <li class="compare">
        <Segments
          label={t('mr.diff.compare')}
          options={[
            { value: 'all', label: t('mr.diff.all') },
            { value: 'since', label: t('mr.diff.since') },
          ]}
          value={review.sinceReview ? 'since' : 'all'}
          onPick={(value) => void review.compareSinceReview(value === 'since')}
        />
      </li>
    {/if}
    {#if files.length === 0}
      <li class="view-note">
        {review.sinceReview && !review.commit ? t('mr.diff.none_since') : t('mr.changes.none')}
      </li>
    {/if}
    {@render tree(written)}
    {#if generated.length > 0}
      <li class="generated">
        <button
          type="button"
          class="toggle"
          aria-expanded={showGenerated}
          onclick={() => (showGenerated = !showGenerated)}
        >
          <span aria-hidden="true">{showGenerated ? '▾' : '▸'}</span>
          {t('mr.changes.generated', {
            count: `${files.filter((file) => file.generated).length}`,
          })}
        </button>
      </li>
      {#if showGenerated || review.file?.generated}
        {@render tree(generated)}
      {/if}
    {/if}
  </ul>

  <Splitter
    width={treeWidth.width}
    min={VIEW_LIST_MIN}
    max={VIEW_LIST_MAX}
    label={t('views.resize')}
    origin={() => columns?.getBoundingClientRect().left ?? 0}
    onResize={(width) => treeWidth.resize(width)}
  />

  <div class="view-detail">
    <div class="view-bar">
      <span class="what"><strong>{review.file?.path ?? ''}</strong></span>
      <span class="spacer"></span>
      {#if review.file && !review.commit && !own}
        {@const shown = review.file}
        <button
          type="button"
          class="view-chip"
          aria-pressed={shown.seen}
          onclick={() => void review.markSeen(shown, !shown.seen)}
        >
          ✓ {t('mr.seen')}
        </button>
      {/if}
    </div>
    <div class="tools">
      <Segments
        label={t('mr.diff.label')}
        options={[
          { value: 'split', label: t('mr.diff.split') },
          { value: 'unified', label: t('mr.diff.unified') },
        ]}
        value={review.split.on ? 'split' : 'unified'}
        onPick={(value) => {
          if ((value === 'split') !== review.split.on) review.split.toggle();
        }}
      />
      <button
        type="button"
        class="view-chip"
        aria-pressed={review.ignoreBlanks}
        onclick={() => void review.toggleBlanks()}
      >
        {t('mr.diff.blanks')}
      </button>
      <button
        type="button"
        class="view-chip"
        aria-pressed={review.folded.on}
        onclick={() => review.folded.toggle()}
      >
        {t('mr.diff.fold')}
      </button>
      <span class="keys">{t('mr.diff.keys')}</span>
    </div>
    <div class="view-scroll diff" bind:this={scroller}>
      {#if moving || outdated.length > 0 || gone.length > 0}
        <div class="above">
          {#if moving}
            <div class="moving" role="status">
              <span>{t('mr.unsent.moving')}</span>
              <button type="button" class="view-button" onclick={() => (moving = null)}>
                {t('mr.comment.cancel')}
              </button>
            </div>
          {/if}
          {#each gone as kept (kept.comment.id)}
            <MrDraftComment {kept} state={review} onMove={() => (moving = kept)} {t} />
          {/each}
          {#each outdated as shown (shown.discussion.id)}
            <MrDiscussion {shown} state={review} {locale} {t} />
          {/each}
        </div>
      {/if}
      {#if review.file === null}
        <p class="view-note">{t('mr.diff.pick')}</p>
      {:else if review.diffLoading && review.diff === null}
        <p class="view-note">{t('mr.diff.loading')}</p>
      {:else if review.diff === null}
        <p class="view-note">{t('mr.diff.missing')}</p>
      {:else if review.diff.diff.diff.trim() === ''}
        <p class="view-note">{t('mr.diff.empty')}</p>
      {:else}
        <DiffView
          diff={review.diff.diff.diff}
          language={review.diff.diff.language}
          split={review.split.on}
          fold={review.folded.on}
          fresh={review.diff.newLines}
          onPick={review.commentable ? onPick : undefined}
          picked={composer}
          {hasBelow}
          {below}
          {t}
        />
      {/if}
    </div>
  </div>
</div>

<style>
  .changes {
    min-height: 0;
  }

  /* The name, then its changes and whether it was seen, both at the right edge. */
  li.file {
    display: flex;
    gap: var(--space-6);
    align-items: center;
  }

  li.file .view-row {
    flex: 1;
    min-width: 0;
  }

  .fresh {
    flex: none;
    width: 7px;
    height: 7px;
    background: var(--color-signal-your-turn);
    border-radius: var(--radius-full);
  }

  .compare,
  .commit {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    align-items: flex-start;
    margin-bottom: var(--space-8);
    padding: 0 var(--space-4) var(--space-8);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .folder {
    display: block;
    padding: var(--space-4) var(--space-8) var(--space-2);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .gone {
    text-decoration: line-through;
  }

  .added,
  .removed,
  .binary {
    flex: none;
    font-size: var(--font-size-sm);
  }

  .added {
    color: var(--color-feedback-success);
  }

  .removed {
    color: var(--color-feedback-error);
  }

  .binary {
    color: var(--color-text-faint);
  }

  .generated {
    margin-top: var(--space-10);
    padding-top: var(--space-6);
    border-top: 1px solid var(--color-surface-line);
  }

  .toggle {
    padding: var(--space-4) var(--space-8);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    cursor: pointer;
    background: none;
    border: 0;
  }

  .toggle:hover {
    color: var(--color-text-strong);
  }

  .tools {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
    align-items: center;
    padding: var(--space-6) var(--space-12) var(--space-6) var(--space-16);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .keys {
    margin-left: auto;
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .diff {
    container-type: inline-size;
    background: var(--color-editor-background);
  }

  .above {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    padding: var(--space-10) var(--space-16);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .moving {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    color: var(--color-signal-your-turn);
  }

  .composer:not(:first-child) {
    margin-top: var(--space-8);
  }
</style>
