<script lang="ts">
  // What is picked in the history (spec 0021, C1 to C6): a commit with its message and files,
  // or the files that differ over several commits. A picked file shows
  // how it differs there, over the whole log.
  import type { Locale, MergeRequestMark, PipelineState } from './bridge';
  import GitCommitFiles from './GitCommitFiles.svelte';
  import type { GitLogState } from './gitLog.svelte';
  import { requestsByCommit } from './gitMarks';
  import { openLink } from './links';
  import { commitTime } from './gitTime';
  import type { Translate } from './i18n';

  let {
    log,
    requests = [],
    locale,
    t,
    onOpenReview,
  }: {
    log: GitLogState;
    /** The open merge requests; one at the picked commit gets a card (spec 0027, O4). */
    requests?: MergeRequestMark[];
    locale: Locale;
    t: Translate;
    /** Opens the review of a merge request over the log (O5). */
    onOpenReview?: (number: number) => void;
  } = $props();

  const PIPELINES: Record<PipelineState, Parameters<Translate>[0]> = {
    pending: 'mr.pipeline.pending',
    running: 'mr.pipeline.running',
    success: 'mr.pipeline.success',
    failed: 'mr.pipeline.failed',
    canceled: 'mr.pipeline.canceled',
    skipped: 'mr.pipeline.skipped',
    manual: 'mr.pipeline.manual',
  };

  const cards = $derived.by(() => {
    const id = log.detail?.id;
    return id ? (requestsByCommit(requests, log.refs?.refs ?? []).get(id) ?? []) : [];
  });

  function reviewText(request: MergeRequestMark): string | null {
    switch (request.review.kind) {
      case 'toReview':
        return t('mr.review.to_review');
      case 'approved':
        return t('mr.review.approved');
      case 'author':
        return t('mr.review.author');
      case 'newCommits':
        return t('mr.review.new_commits', { count: `${request.review.count}` });
      case 'newReplies':
        return t('mr.review.new_replies', { count: `${request.review.count}` });
      case 'none':
        return null;
    }
  }

  /** So many branches are named; the others are counted. */
  const NAMED = 2;
  const COPIED_MS = 1500;

  const detail = $derived(log.detail);
  const several = $derived(log.selected.length > 1);
  const files = $derived(log.files);
  const gone = $derived(several ? log.range === null : detail === null);

  const message = $derived.by(() => {
    const text = detail?.message.trim() ?? '';
    const end = text.indexOf('\n');

    return end < 0
      ? { subject: text, body: '' }
      : { subject: text.slice(0, end), body: text.slice(end).trim() };
  });

  const holders = $derived.by(() => {
    const branches = detail?.branches ?? [];
    if (branches.length === 0) return null;

    const names = branches.slice(0, NAMED).join(', ');
    const rest = branches.length - NAMED;
    const text =
      rest > 0
        ? t('git_log.detail.in_more', { names, count: `${rest}` })
        : t('git_log.detail.in', { names });

    return { text, all: branches.join('\n') };
  });

  let copied = $state(false);

  function copyId(id: string) {
    void navigator.clipboard.writeText(id);
    copied = true;
    setTimeout(() => (copied = false), COPIED_MS);
  }
</script>

<section class="detail" aria-label={t('git_log.detail.label')}>
  {#if log.selected.length === 0}
    <p class="view-note">{t('git_log.detail.nothing')}</p>
  {:else if gone}
    <p class="view-note">{t('git_log.detail.gone')}</p>
  {:else if files !== null}
    <div class="view-scroll content">
      {#if several}
        <h3>{t('git_log.detail.several', { count: `${log.selected.length}` })}</h3>
      {:else if detail}
        {#each cards as request (request.number)}
          {@const review = reviewText(request)}
          {@const ticketKey = request.ticket?.key.map((part) => part.text).join('') ?? ''}
          <div
            class="card"
            class:reviewer={request.reviewer}
            role="group"
            aria-label={t('mr.card.label', { reference: request.reference })}
          >
            <p class="card-title">
              <span class="reference">{request.reference}</span>
              {request.title}
            </p>
            <p class="card-facts">
              {#if request.pipeline}
                <span class="pipeline {request.pipeline.state}">
                  {t(PIPELINES[request.pipeline.state])}
                </span>
              {/if}
              {#if request.ticket?.url}
                <button
                  type="button"
                  class="link"
                  onclick={() => void openLink(request.ticket!.url!)}
                >
                  {ticketKey}
                </button>
              {:else if ticketKey}
                <span>{ticketKey}</span>
              {/if}
              {#if review}<span class="card-review {request.review.kind}">{review}</span>{/if}
            </p>
            {#if onOpenReview}
              <button
                type="button"
                class="view-button"
                onclick={() => onOpenReview(request.number)}
              >
                {t('mr.card.open')}
              </button>
            {/if}
          </div>
        {/each}
        <h3>{message.subject}</h3>
        {#if message.body !== ''}<p class="body">{message.body}</p>{/if}
        <p class="who">
          <strong>{detail.author.name}</strong>
          <span class="mail">{detail.author.email}</span>
          <time>{commitTime(detail.author.atSeconds, locale)}</time>
        </p>
        {#if detail.committer}
          <p class="quiet" title={detail.committer.email}>
            {t('git_log.detail.committer', {
              name: detail.committer.name,
              when: commitTime(detail.committer.atSeconds, locale),
            })}
          </p>
        {/if}
        <p class="id">
          <code>{detail.id}</code>
          <button type="button" class="link" onclick={() => copyId(detail.id)}>
            {copied ? t('console.code.copied') : t('git_log.copy_id')}
          </button>
        </p>
        {#if detail.parents.length > 0}
          <p class="quiet">
            {t('git_log.detail.parents')}:
            {#each detail.parents as parent (parent)}
              <button type="button" class="link parent" onclick={() => void log.jump(parent)}>
                {parent.slice(0, 7)}
              </button>
            {/each}
          </p>
        {/if}
        {#if holders}<p class="quiet" title={holders.all}>{holders.text}</p>{/if}
      {/if}

      <h4>
        {files.length === 0
          ? t('git_log.detail.no_files')
          : t('git_log.detail.files', { count: `${files.length}` })}
      </h4>
      <GitCommitFiles {files} onPick={(file) => void log.openDiff(file)} {t} />
    </div>
  {/if}
</section>

<style>
  .detail {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
  }

  .content {
    padding: var(--space-16) var(--space-16) var(--space-20);
  }

  /* An open merge request at the picked commit (spec 0027, O4). */
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    align-items: flex-start;
    margin-bottom: var(--space-16);
    padding: var(--space-10) var(--space-12);
    background: color-mix(in srgb, var(--color-surface-panel) var(--tint-strong), transparent);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .card.reviewer {
    border-color: color-mix(in srgb, var(--color-signal-your-turn) var(--tint-strong), transparent);
  }

  .card p {
    margin: 0;
  }

  .card-title {
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .reference {
    font-family: var(--font-code);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .card-facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4) var(--space-12);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .pipeline.success {
    color: var(--color-feedback-success);
  }

  .pipeline.failed {
    color: var(--color-feedback-error);
  }

  .card-review.toReview,
  .card-review.newCommits,
  .card-review.newReplies {
    color: var(--color-signal-your-turn);
  }

  h3 {
    margin: 0 0 var(--space-8);
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-bold);
    line-height: 1.4;
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
    user-select: text;
  }

  h4 {
    margin: var(--space-16) 0 var(--space-6);
    padding-top: var(--space-12);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
    border-top: 1px solid var(--color-surface-line);
  }

  p {
    margin: 0 0 var(--space-6);
    font-size: var(--font-size-sm);
    overflow-wrap: anywhere;
  }

  .body {
    margin-bottom: var(--space-12);
    color: var(--color-text-normal);
    white-space: pre-wrap;
    user-select: text;
  }

  .who {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-8);
    color: var(--color-text-muted);
    user-select: text;
  }

  .who strong {
    color: var(--color-text-strong);
  }

  .quiet {
    color: var(--color-text-muted);
  }

  .id {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-10);
    align-items: baseline;
  }

  code {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    user-select: text;
  }

  .link {
    padding: 0;
    font: inherit;
    color: var(--color-brand-secondary-end);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .link:hover {
    text-decoration: underline;
  }

  .parent {
    margin-right: var(--space-6);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
  }
</style>
