<script lang="ts">
  // The merge requests of a project (spec 0027, O2, L1 to L5, N3, M1 to M3). It slides in from
  // the right like the Git log and lies over console or project overview.
  import type { Locale, MergeRequestRow, MergeRequestScope, PipelineState } from './bridge';
  import FilterChoices from './FilterChoices.svelte';
  import FilterPopup from './FilterPopup.svelte';
  import { forgeErrorDetails, forgeErrorText } from './forgeErrors';
  import type { Translate } from './i18n';
  import { ago } from './inputHistory';
  import type { MergeRequestsState } from './mergeRequests.svelte';
  import { openLink } from './links';
  import MrReview from './MrReview.svelte';

  let {
    requests,
    locale,
    t,
  }: {
    requests: MergeRequestsState;
    locale: Locale;
    t: Translate;
  } = $props();

  /** Opens the review of a merge request in place of the list (L5, O5). */
  function onOpen(number: number) {
    picked = number;
    void requests.openReview(number);
  }

  const SCOPES: { scope: MergeRequestScope; text: Parameters<Translate>[0] }[] = [
    { scope: 'reviewer', text: 'mr.scope.reviewer' },
    { scope: 'mine', text: 'mr.scope.mine' },
    { scope: 'all', text: 'mr.scope.all' },
  ];

  const PIPELINES: Record<PipelineState, Parameters<Translate>[0]> = {
    pending: 'mr.pipeline.pending',
    running: 'mr.pipeline.running',
    success: 'mr.pipeline.success',
    failed: 'mr.pipeline.failed',
    canceled: 'mr.pipeline.canceled',
    skipped: 'mr.pipeline.skipped',
    manual: 'mr.pipeline.manual',
  };

  let backButton = $state<HTMLButtonElement>();
  let authorSearch = $state('');
  let labelSearch = $state('');
  let picked = $state<number | null>(null);

  const list = $derived(requests.list);
  const filter = $derived(list?.filter);
  const rows = $derived(list ? [...list.waiting, ...list.others] : []);
  const signedOut = $derived(
    requests.error?.kind === 'needsToken' || requests.error?.kind === 'rejected',
  );
  const nowSeconds = $derived(Math.floor(Date.now() / 1000));

  const authorChoices = $derived(
    (list?.authors ?? [])
      .map((author) => ({
        value: author.user,
        label: author.name ? `${author.name} (@${author.user})` : `@${author.user}`,
      }))
      .filter((choice) => choice.label.toLowerCase().includes(authorSearch.trim().toLowerCase())),
  );
  const labelChoices = $derived(
    (list?.labels ?? [])
      .map((label) => ({ value: label, label }))
      .filter((choice) => choice.label.toLowerCase().includes(labelSearch.trim().toLowerCase())),
  );

  $effect(() => backButton?.focus({ preventScroll: true }));

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (requests.review.number !== null) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    event.stopPropagation();
    requests.close();
  }

  /** Arrows pick a merge request, Enter opens it (L5). */
  function onListKeydown(event: KeyboardEvent) {
    if (rows.length === 0) return;
    const at = rows.findIndex((row) => row.number === picked);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = at < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, at + step));
      picked = rows[next]!.number;
      document.getElementById(`mr-${picked}`)?.focus();
    }
  }

  function chosen(value: string | null | undefined): string[] {
    return value == null ? [] : [value];
  }

  function fetchedText(): string {
    if (!list?.fetchedSeconds) return '';
    const time = ago(list.fetchedSeconds, nowSeconds, locale);
    return list.offline ? t('mr.offline', { time }) : t('mr.fetched', { time });
  }

  function reviewText(row: MergeRequestRow): string | null {
    switch (row.review.kind) {
      case 'toReview':
        return t('mr.review.to_review');
      case 'approved':
        return t('mr.review.approved');
      case 'author':
        return t('mr.review.author');
      case 'newCommits':
        return t('mr.review.new_commits', { count: `${row.review.count}` });
      case 'newReplies':
        return t('mr.review.new_replies', { count: `${row.review.count}` });
      case 'none':
        return null;
    }
  }
</script>

<svelte:document onkeydown={onKeydown} />

{#snippet marked(
  parts: { text: string; found: boolean }[],
)}{#each parts as part, index (index)}{#if part.found}<mark>
        {part.text}
      </mark>{:else}{part.text}{/if}{/each}{/snippet}

{#snippet row(request: MergeRequestRow)}
  {@const review = reviewText(request)}
  <li>
    <button
      type="button"
      id="mr-{request.number}"
      class="row"
      class:picked={picked === request.number}
      onfocus={() => (picked = request.number)}
      onclick={() => onOpen(request.number)}
    >
      <span class="first">
        <span class="number">{@render marked(request.reference)}</span>
        {#if request.pipeline}
          <span
            class="pipeline {request.pipeline}"
            title={t(PIPELINES[request.pipeline])}
            aria-label={t(PIPELINES[request.pipeline])}
          ></span>
        {/if}
        <span class="title">{@render marked(request.title)}</span>
        {#if request.draft}<span class="tag draft">{t('mr.draft')}</span>{/if}
        {#if review}
          <span class="tag review {request.review.kind}">{review}</span>
        {/if}
      </span>
      <span class="second">
        <span class="branches">
          {@render marked(request.sourceBranch)} → {@render marked(request.targetBranch)}
        </span>
        <span class="author">{@render marked(request.author)}</span>
        {#if request.ticket}
          <span class="ticket">{@render marked(request.ticket.key)}</span>
        {/if}
        {#if request.openDiscussions > 0}
          <span
            class="discussions"
            title={t('mr.discussions', { count: `${request.openDiscussions}` })}
          >
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M2 2.5h8v5.5H6L3.5 10V8H2z" stroke="currentColor" />
            </svg>
            {request.openDiscussions}
          </span>
        {/if}
        {#if request.size}
          <span class="size" title={t('mr.files', { count: `${request.size.files}` })}>
            <span class="added">+{request.size.added}</span>
            <span class="removed">−{request.size.removed}</span>
          </span>
        {/if}
        <time>{ago(request.updatedSeconds, nowSeconds, locale)}</time>
      </span>
    </button>
    {#if request.ticket?.url}
      <button
        type="button"
        class="ticket-link"
        title={request.ticket.url}
        aria-label={request.ticket.url}
        onclick={() => void openLink(request.ticket!.url!)}
      >
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M5 2H2v8h8V7M7 1.5h3.5V5M10.5 1.5L5.5 6.5" stroke="currentColor" />
        </svg>
      </button>
    {/if}
  </li>
{/snippet}

{#if requests.review.number !== null}
  <MrReview state={requests.review} {locale} {t} onBack={() => void requests.closeReview()} />
{:else}
  <section class="requests" aria-label={t('mr.title')}>
    <header>
      <button type="button" class="back" bind:this={backButton} onclick={() => requests.close()}>
        <svg aria-hidden="true" width="7" height="12" viewBox="0 0 7 12" fill="none">
          <path d="M6 1L1 6l5 5" stroke="currentColor" stroke-width="1.6" />
        </svg>
        {t('console.tool.back')}
      </button>
      <h2>{t('mr.title')}</h2>
      <span class="project">{requests.project?.name}</span>
      <span class="fetched" role="status">
        {requests.loading ? t('mr.fetching') : fetchedText()}
      </span>
      <button
        type="button"
        class="view-button"
        disabled={requests.loading}
        onclick={() => void requests.reload()}
      >
        {t('mr.reload')}
      </button>
    </header>

    {#if requests.loading && !list}
      <div class="view-progress"></div>
    {/if}

    {#if requests.error}
      <div class="problem" role="alert">
        {#if signedOut && 'host' in requests.error}
          <p>{t('mr.signed_out', { host: requests.error.host })}</p>
          <button type="button" class="view-button" onclick={() => void requests.signIn()}>
            {t('mr.sign_in')}
          </button>
        {:else}
          {@const details = forgeErrorDetails(requests.error)}
          <p>{forgeErrorText(t, requests.error)}</p>
          {#if details}
            <details>
              <summary>{t('forges.details')}</summary>
              <pre>{details}</pre>
            </details>
          {/if}
        {/if}
      </div>
    {/if}

    {#if list && filter}
      <div class="bar" role="group" aria-label={t('mr.filter.label')}>
        <input
          type="search"
          class="search"
          aria-label={t('mr.search')}
          placeholder={t('mr.search')}
          value={requests.text}
          oninput={(event) => void requests.search(event.currentTarget.value)}
        />
        <div class="scopes" role="radiogroup" aria-label={t('mr.scope.label')}>
          {#each SCOPES as { scope, text } (scope)}
            <button
              type="button"
              role="radio"
              aria-checked={filter.scope === scope}
              onclick={() => void requests.narrow({ scope })}
            >
              {t(text)}
            </button>
          {/each}
        </div>
        <button
          type="button"
          class="view-chip"
          aria-pressed={filter.failedPipeline}
          onclick={() => void requests.narrow({ failedPipeline: !filter.failedPipeline })}
        >
          {t('mr.filter.failed')}
        </button>
        <button
          type="button"
          class="view-chip"
          aria-pressed={filter.hideDrafts}
          onclick={() => void requests.narrow({ hideDrafts: !filter.hideDrafts })}
        >
          {t('mr.filter.hide_drafts')}
        </button>
        <FilterPopup label={t('mr.filter.author')} pressed={filter.author != null}>
          <FilterChoices
            label={t('mr.filter.author')}
            search={authorSearch}
            choices={authorChoices}
            chosen={chosen(filter.author)}
            nothing={t('mr.filter.nothing')}
            onSearch={(text) => (authorSearch = text)}
            onToggle={(user) =>
              void requests.narrow({ author: filter.author === user ? null : user })}
            {t}
          />
        </FilterPopup>
        <FilterPopup label={t('mr.filter.tag')} pressed={filter.label != null}>
          <FilterChoices
            label={t('mr.filter.tag')}
            search={labelSearch}
            choices={labelChoices}
            chosen={chosen(filter.label)}
            nothing={t('mr.filter.nothing')}
            onSearch={(text) => (labelSearch = text)}
            onToggle={(label) =>
              void requests.narrow({ label: filter.label === label ? null : label })}
            {t}
          />
        </FilterPopup>
      </div>

      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="list" onkeydown={onListKeydown}>
        {#if list.total === 0}
          <p class="view-note">{t('mr.none')}</p>
        {:else if rows.length === 0}
          <p class="view-note">{t('mr.none_found')}</p>
        {/if}
        {#if list.waiting.length > 0}
          <h3>{t('mr.group.waiting')} <span class="count">{list.waiting.length}</span></h3>
          <ul>
            {#each list.waiting as request (request.number)}{@render row(request)}{/each}
          </ul>
        {/if}
        {#if list.others.length > 0}
          {#if list.waiting.length > 0}<h3>{t('mr.group.others')}</h3>{/if}
          <ul>
            {#each list.others as request (request.number)}{@render row(request)}{/each}
          </ul>
        {/if}
      </div>
    {/if}
  </section>
{/if}

<style>
  .requests {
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
    margin: 0;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .project {
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
  }

  .fetched {
    margin-left: auto;
    font-size: var(--font-size-sm);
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
    color: var(--color-text-muted);
    white-space: pre-wrap;
  }

  .bar {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
    align-items: center;
    padding: var(--space-10) var(--space-16);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .search {
    flex: 1 1 220px;
    min-width: 160px;
    height: 30px;
    padding: 0 var(--space-10);
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .scopes {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .scopes button {
    height: 28px;
    padding: 0 var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    cursor: pointer;
    background: none;
    border: none;
  }

  .scopes button[aria-checked='true'] {
    color: var(--color-text-strong);
    background: var(--color-accent-soft);
  }

  .list {
    flex: 1;
    min-height: 0;
    padding: var(--space-6) var(--space-16) var(--space-24);
    overflow: auto;
  }

  h3 {
    margin: var(--space-16) 0 var(--space-6);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  .count {
    color: var(--color-signal-needs-you);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    position: relative;
  }

  .row {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    width: 100%;
    padding: var(--space-8) var(--space-12);
    font: inherit;
    text-align: left;
    cursor: pointer;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .row:hover,
  .row.picked {
    border-color: var(--color-surface-line-strong);
  }

  .row:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 1px;
  }

  .first,
  .second {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-width: 0;
  }

  .number {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .title {
    min-width: 0;
    overflow: hidden;
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pipeline {
    flex: none;
    width: 8px;
    height: 8px;
    background: var(--color-text-faint);
    border-radius: var(--radius-full);
  }

  .pipeline.success {
    background: var(--color-feedback-success);
  }

  .pipeline.failed {
    background: var(--color-feedback-error);
  }

  .pipeline.running,
  .pipeline.pending {
    background: var(--color-signal-working);
  }

  .tag {
    flex: none;
    padding: 1px var(--space-8);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
  }

  .tag.toReview,
  .tag.newCommits,
  .tag.newReplies {
    color: var(--color-signal-needs-you);
    border-color: currentColor;
  }

  .tag.approved {
    color: var(--color-feedback-success);
    border-color: currentColor;
  }

  .second {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .branches {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .author,
  .ticket,
  .discussions,
  .size,
  time {
    flex: none;
  }

  .ticket {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
  }

  .discussions {
    display: flex;
    gap: var(--space-4);
    align-items: center;
  }

  .size {
    display: flex;
    gap: var(--space-4);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
  }

  .added {
    color: var(--color-feedback-success);
  }

  .removed {
    color: var(--color-feedback-error);
  }

  time {
    margin-left: auto;
    color: var(--color-text-faint);
  }

  .ticket-link {
    position: absolute;
    top: 8px;
    right: 8px;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    color: var(--color-text-muted);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: var(--radius-md);
  }

  .ticket-link:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-line);
  }

  mark {
    color: inherit;
    background: var(--color-search-hit, var(--color-accent-soft));
    border-radius: var(--radius-xs);
  }
</style>
