<script lang="ts">
  // The review of a merge request (spec 0027, R1, O5): a header with "Back", the merge
  // request and when it was fetched, then three tabs like the views of a session.
  import Checkbox from './Checkbox.svelte';
  import type { Locale } from './bridge';
  import { forgeErrorDetails, forgeErrorText } from './forgeErrors';
  import type { Translate } from './i18n';
  import { ago } from './inputHistory';
  import { openLink } from './links';
  import MrChanges from './MrChanges.svelte';
  import MrApproveDialog from './MrApproveDialog.svelte';
  import MrOverview from './MrOverview.svelte';
  import { keptDialogLayout } from './dialogLayout.svelte';
  import Splitter from './Splitter.svelte';
  import { VIEW_LIST_MAX, VIEW_LIST_MIN, ViewListWidthState } from './viewListWidth.svelte';
  import { inTreeOrder, type MrReviewState, type ReviewTab } from './mrReview.svelte';

  let {
    state: review,
    locale,
    t,
    onBack,
  }: {
    state: MrReviewState;
    locale: Locale;
    t: Translate;
    /** Back to where the review was opened from (O5). */
    onBack: () => void;
  } = $props();

  let backButton = $state<HTMLButtonElement>();
  /** The dialog "Approve …" is open (A3). */
  let approving = $state(false);
  /** The width of the files and commits beside the overview; the line before them moves it. */
  const sideWidth = new ViewListWidthState(keptDialogLayout(), 'mr-side-width', 420);
  let overviewWidth = $state(0);
  let overviewBox = $state<HTMLDivElement>();
  const nowSeconds = $derived(Math.floor(Date.now() / 1000));
  const shown = $derived(review.review);

  const TABS: { tab: ReviewTab; text: Parameters<Translate>[0] }[] = [
    { tab: 'overview', text: 'mr.tab.overview' },
    { tab: 'changes', text: 'mr.tab.changes' },
    { tab: 'commits', text: 'mr.tab.commits' },
  ];

  $effect(() => backButton?.focus({ preventScroll: true }));

  function count(tab: ReviewTab): number | null {
    if (!shown) return null;
    if (tab === 'changes') return shown.files.length;
    if (tab === 'commits') return shown.commits.length;
    return shown.openDiscussions > 0 ? shown.openDiscussions : null;
  }

  function fetchedText(): string {
    if (!shown?.fetchedSeconds) return '';
    const time = ago(shown.fetchedSeconds, nowSeconds, locale);
    return shown.offline ? t('mr.offline', { time }) : t('mr.fetched', { time });
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    event.stopPropagation();
    event.preventDefault();
    onBack();
  }
</script>

<svelte:document onkeydown={onKeydown} />

<section class="review" aria-label={shown ? `${shown.reference} ${shown.title}` : t('mr.title')}>
  <header>
    <button type="button" class="back" bind:this={backButton} onclick={onBack}>
      <svg aria-hidden="true" width="7" height="12" viewBox="0 0 7 12" fill="none">
        <path d="M6 1L1 6l5 5" stroke="currentColor" stroke-width="1.6" />
      </svg>
      {t('console.tool.back')}
    </button>
    {#if shown}
      <h2><span class="reference">{shown.reference}</span> {shown.title}</h2>
    {/if}
    <span class="fetched" role="status">
      {review.loading ? t('mr.fetching_one') : fetchedText()}
    </span>
    {#if shown && shown.me && shown.review.kind !== 'author'}
      {#if shown.approved}
        <button
          type="button"
          class="view-button"
          disabled={review.writing}
          onclick={() => void review.unapprove()}
        >
          {t('mr.unapprove')}
        </button>
      {:else}
        <button type="button" class="view-button approve" onclick={() => (approving = true)}>
          {t('mr.approve_open')}
        </button>
      {/if}
    {/if}
    {#if shown}
      <button type="button" class="view-button" onclick={() => void openLink(shown.webUrl)}>
        {t('mr.open_in_browser')}
      </button>
    {/if}
    <button
      type="button"
      class="view-button"
      disabled={review.loading}
      onclick={() => void review.reload()}
    >
      {t('mr.reload')}
    </button>
  </header>

  {#if shown}
    <div class="tabs" role="group" aria-label={t('mr.tab.label')}>
      {#each TABS as { tab, text } (tab)}
        {@const number = count(tab)}
        <button type="button" aria-pressed={review.tab === tab} onclick={() => review.showTab(tab)}>
          {t(text)}
          {#if number !== null}<span class="count">{number}</span>{/if}
        </button>
      {/each}
    </div>
  {/if}

  {#if review.loading && !shown}
    <div class="view-progress"></div>
  {/if}

  {#if review.error}
    {@const details = forgeErrorDetails(review.error)}
    <div class="problem" role="alert">
      <p>{forgeErrorText(t, review.error)}</p>
      {#if details}
        <details>
          <summary>{t('forges.details')}</summary>
          <pre>{details}</pre>
        </details>
      {/if}
    </div>
  {/if}

  {#if shown}
    {#if shown.base == null && review.tab !== 'overview'}
      <p class="view-note">{t('mr.not_here')}</p>
    {:else if review.tab === 'overview'}
      <div class="overview" bind:clientWidth={overviewWidth} bind:this={overviewBox}>
        <MrOverview review={shown} state={review} {locale} {t} />
        {#if shown.base != null}
          <!-- The splitter moves the width of the overview; the side gets the rest. -->
          <Splitter
            width={overviewWidth - sideWidth.width}
            min={overviewWidth - VIEW_LIST_MAX}
            max={overviewWidth - VIEW_LIST_MIN}
            label={t('views.resize')}
            origin={() => overviewBox?.getBoundingClientRect().left ?? 0}
            onResize={(left) => sideWidth.resize(overviewWidth - left)}
          />
          <aside
            class="side view-scroll"
            style:width="{sideWidth.width}px"
            aria-label={t('mr.overview.files')}
          >
            <h3>
              {t('mr.overview.files')}
              {#if shown.review.kind !== 'author'}<span class="progress">
                  {t('mr.seen_progress', {
                    seen: `${review.seenCount}`,
                    total: `${shown.files.length}`,
                  })}
                </span>{/if}
            </h3>
            <ul>
              {#each inTreeOrder(shown.files) as file (file.path)}
                <li>
                  {#if shown.review.kind !== 'author'}<Checkbox
                      tone="success"
                      checked={file.seen}
                      label={t('mr.seen_file', { path: file.path })}
                      onChange={(seen) => void review.markSeen(file, seen)}
                    />{/if}
                  <button type="button" class="link" onclick={() => void review.pick(file)}>
                    {file.path}
                  </button>
                  {#if file.newSinceReview}
                    <span class="fresh" title={t('mr.new_since_review')}></span>
                  {/if}
                </li>
              {/each}
            </ul>
            <h3>{t('mr.tab.commits')}</h3>
            <ul>
              {#each shown.commits as commit (commit.id)}
                <li>
                  <button type="button" class="link" onclick={() => void review.showCommit(commit)}>
                    {commit.subject}
                  </button>
                  {#if commit.newSinceReview}
                    <span class="fresh" title={t('mr.new_since_review')}></span>
                  {/if}
                </li>
              {/each}
            </ul>
          </aside>
        {/if}
      </div>
    {:else if review.tab === 'changes'}
      <MrChanges state={review} {locale} {t} />
    {:else}
      <div class="view-scroll">
        {#if shown.commits.length === 0}
          <p class="view-note">{t('mr.commits.none')}</p>
        {/if}
        <ul class="commits">
          {#each shown.commits as commit (commit.id)}
            <li>
              <button type="button" class="commit" onclick={() => void review.showCommit(commit)}>
                <span class="id">{commit.id.slice(0, 8)}</span>
                <span class="subject">{commit.subject}</span>
                {#if commit.newSinceReview}
                  <span class="view-pill new">{t('mr.commits.new')}</span>
                {/if}
                <span class="author">{commit.author}</span>
                <time>{ago(commit.atSeconds, nowSeconds, locale)}</time>
              </button>
            </li>
          {/each}
        </ul>
      </div>
    {/if}
    {#if shown.draftComments.length > 0}
      <footer class="draft-bar">
        <span>
          {shown.draftComments.length === 1
            ? t('mr.unsent.count_one')
            : t('mr.unsent.count', { count: `${shown.draftComments.length}` })}
        </span>
        <button
          type="button"
          class="view-button send"
          disabled={review.writing}
          onclick={() => void review.sendDraft()}
        >
          {t('mr.unsent.send')}
        </button>
      </footer>
    {/if}
  {/if}
</section>

{#if approving}
  <MrApproveDialog state={review} {t} onClose={() => (approving = false)} />
{/if}

<style>
  .review {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--color-surface-ink);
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
    flex: none;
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

  h2 {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .reference {
    font-family: var(--font-code);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .fetched {
    flex: none;
    margin-left: auto;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .tabs {
    flex: none;
    display: flex;
    gap: var(--space-2);
    padding: 0 var(--space-8);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .tabs button {
    position: relative;
    height: 38px;
    padding: 0 var(--space-12);
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .tabs button:hover {
    color: var(--color-text-strong);
  }

  .tabs button[aria-pressed='true'] {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .tabs button[aria-pressed='true']::after {
    content: '';
    position: absolute;
    inset: auto 8px -1px;
    height: 2px;
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border-radius: var(--radius-xs);
    box-shadow: var(--glow-sm) var(--color-brand-primary);
  }

  .count {
    margin-left: var(--space-6);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-faint);
  }

  .problem {
    display: flex;
    flex-direction: column;
    gap: var(--space-10);
    align-items: flex-start;
    padding: var(--space-24);
    font-size: var(--font-size-md);
    color: var(--color-text-normal);
  }

  .problem p {
    margin: 0;
  }

  .problem pre {
    max-height: 200px;
    margin: var(--space-6) 0 0;
    overflow: auto;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
  }

  .commits {
    margin: 0;
    padding: var(--space-10) var(--space-16);
    list-style: none;
  }

  .commits li {
    border-bottom: 1px solid var(--color-surface-line);
  }

  .commit {
    display: flex;
    gap: var(--space-12);
    align-items: baseline;
    width: 100%;
    padding: var(--space-6) var(--space-4);
    font: inherit;
    font-size: var(--font-size-md);
    text-align: left;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .commit:hover {
    background: var(--color-surface-hover);
  }

  .new {
    --tone: var(--color-signal-your-turn);
  }

  .overview {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  .overview > :global(:first-child) {
    flex: 1;
    min-width: 0;
  }

  .side {
    flex: none;
    max-width: 60%;
    padding: var(--space-16);
  }

  .side h3 {
    display: flex;
    gap: var(--space-8);
    align-items: baseline;
    margin: 0 0 var(--space-8);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .side h3:not(:first-child) {
    margin-top: var(--space-16);
  }

  .progress {
    margin-left: auto;
    font-weight: var(--font-weight-normal);
    text-transform: none;
    letter-spacing: 0;
    color: var(--color-text-faint);
  }

  .side ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .side li {
    display: flex;
    gap: var(--space-6);
    align-items: center;
    min-height: 24px;
    font-size: var(--font-size-sm);
  }

  .link {
    min-width: 0;
    padding: 0;
    overflow: hidden;
    font: inherit;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .link:hover {
    color: var(--color-text-strong);
    text-decoration: underline;
  }

  .fresh {
    flex: none;
    width: 7px;
    height: 7px;
    background: var(--color-signal-your-turn);
    border-radius: var(--radius-full);
  }

  .id {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .subject {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .author,
  time {
    flex: none;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  /* The draft waits to be sent (K3). */
  .draft-bar {
    flex: none;
    display: flex;
    gap: var(--space-12);
    align-items: center;
    justify-content: flex-end;
    padding: var(--space-8) var(--space-16);
    font-size: var(--font-size-md);
    color: var(--color-signal-your-turn);
    background: var(--color-surface-panel);
    border-top: 1px solid var(--color-surface-line);
  }

  .draft-bar .send:not(:disabled) {
    color: var(--color-text-strong);
    border-color: var(--color-signal-your-turn);
    background: color-mix(in srgb, var(--color-signal-your-turn) var(--tint-soft), transparent);
  }

  header .approve {
    color: var(--color-feedback-success);
    border-color: color-mix(in srgb, var(--color-feedback-success) var(--tint-strong), transparent);
  }
</style>
