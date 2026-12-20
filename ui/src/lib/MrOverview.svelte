<script lang="ts">
  // The overview of a merge request (spec 0027, R2): what it is about at a glance, then its
  // description, drawn as Markdown like the answers of Claude. Below it the discussions about
  // the merge request as a whole, with a field for a comment of the user's own (I3).
  import AnswerText from './AnswerText.svelte';
  import type { Locale, MergeRequestReview, PipelineState } from './bridge';
  import type { Translate } from './i18n';
  import { openLink } from './links';
  import MrCommentBox from './MrCommentBox.svelte';
  import MrDiscussion from './MrDiscussion.svelte';
  import MrDraftComment from './MrDraftComment.svelte';
  import MrReviewerPicker from './MrReviewerPicker.svelte';
  import type { MrReviewState } from './mrReview.svelte';

  let {
    review,
    state: reviewState,
    locale,
    t,
  }: { review: MergeRequestReview; state: MrReviewState; locale: Locale; t: Translate } = $props();

  let writing = $state(false);
  /** The reviewer picker is open (A1). */
  let picking = $state(false);
  const general = $derived(reviewState.generalDiscussions);
  const generalDraft = $derived(review.draftComments.filter((kept) => !kept.comment.place));

  async function draft(body: string) {
    if (await reviewState.saveDraft({ id: '', body, place: null })) writing = false;
  }

  async function send(body: string) {
    if (await reviewState.sendComment({ id: '', body, place: null })) writing = false;
  }

  const PIPELINES: Record<PipelineState, Parameters<Translate>[0]> = {
    pending: 'mr.pipeline.pending',
    running: 'mr.pipeline.running',
    success: 'mr.pipeline.success',
    failed: 'mr.pipeline.failed',
    canceled: 'mr.pipeline.canceled',
    skipped: 'mr.pipeline.skipped',
    manual: 'mr.pipeline.manual',
  };

  const author = $derived(
    review.author.name
      ? `${review.author.name} (@${review.author.user})`
      : `@${review.author.user}`,
  );
  const ticketKey = $derived(review.ticket?.key.map((part) => part.text).join('') ?? '');

  function pipelineText(): string {
    const pipeline = review.pipeline!;
    const state = t(PIPELINES[pipeline.state]);
    return pipeline.durationSeconds == null
      ? state
      : t('mr.pipeline.took', {
          state,
          minutes: `${Math.max(1, Math.round(pipeline.durationSeconds / 60))}`,
        });
  }
</script>

<div class="overview view-scroll">
  <div class="inner">
    <h3>
      {review.title}
      {#if review.draft}<span class="tag">{t('mr.draft')}</span>{/if}
    </h3>
    <dl>
      <dt>{t('mr.fact.author')}</dt>
      <dd>{author}</dd>
      <dt>{t('mr.fact.branches')}</dt>
      <dd class="code">{review.sourceBranch} → {review.targetBranch}</dd>
      {#if review.pipeline}
        <dt>{t('mr.fact.pipeline')}</dt>
        <dd>
          <span class="pipeline {review.pipeline.state}" aria-hidden="true"></span>
          {#if review.pipeline.webUrl}
            <button
              type="button"
              class="link"
              onclick={() => void openLink(review.pipeline!.webUrl!)}
            >
              {pipelineText()}
            </button>
          {:else}
            {pipelineText()}
          {/if}
        </dd>
      {/if}
      {#if review.ticket}
        <dt>{t('mr.fact.ticket')}</dt>
        <dd>
          {#if review.ticket.url}
            <button type="button" class="link" onclick={() => void openLink(review.ticket!.url!)}>
              {ticketKey}
            </button>
          {:else}
            {ticketKey}
          {/if}
        </dd>
      {/if}
      {#if review.size}
        <dt>{t('mr.fact.size')}</dt>
        <dd>
          <span class="added">+{review.size.added}</span>
          <span class="removed">−{review.size.removed}</span>
          · {t('mr.files', { count: `${review.size.files}` })}
        </dd>
      {/if}
      <dt>{t('mr.fact.reviewers')}</dt>
      <dd class="people">
        {#each review.reviewers as reviewer (reviewer.user.user)}
          <span>
            {reviewer.user.name ?? `@${reviewer.user.user}`}
            {#if reviewer.approved}
              <span class="approved">✓ {t('mr.reviewer.approved')}</span>
            {/if}
          </span>
        {:else}
          {t('mr.no_reviewers')}
        {/each}
        <span class="edit">
          <button type="button" class="view-button small" onclick={() => (picking = true)}>
            {t('mr.reviewers.edit')}
          </button>
          {#if review.me && review.review.kind !== 'author' && !reviewState.isReviewer}
            <button
              type="button"
              class="view-button small"
              disabled={reviewState.writing}
              onclick={() => void reviewState.addMe()}
            >
              {t('mr.reviewers.add_me')}
            </button>
          {/if}
        </span>
      </dd>
      {#if review.labels.length > 0}
        <dt>{t('mr.fact.labels')}</dt>
        <dd>
          {#each review.labels as label (label)}<span class="label">{label}</span>{/each}
        </dd>
      {/if}
    </dl>

    <div class="description">
      {#if review.description.trim() === ''}
        <p class="none">{t('mr.no_description')}</p>
      {:else}
        <AnswerText text={review.description} {t} emoji />
      {/if}
    </div>

    <section class="talk" aria-label={t('mr.talk.title')}>
      <h3>
        {t('mr.talk.title')}
        {#if review.openDiscussions > 0}
          <span class="open">
            {review.openDiscussions === 1
              ? t('mr.discussion.open_one')
              : t('mr.discussions', { count: `${review.openDiscussions}` })}
          </span>
        {/if}
      </h3>
      {#each general as shown (shown.discussion.id)}
        <MrDiscussion {shown} state={reviewState} {locale} {t} />
      {/each}
      {#each generalDraft as kept (kept.comment.id)}
        <MrDraftComment {kept} state={reviewState} {t} />
      {/each}
      {#if writing}
        <MrCommentBox
          writing={reviewState.writing}
          onDraft={(body) => void draft(body)}
          onSend={(body) => void send(body)}
          onCancel={() => (writing = false)}
          {t}
        />
      {:else}
        <button type="button" class="view-button write" onclick={() => (writing = true)}>
          {t('mr.comment.write')}
        </button>
      {/if}
    </section>
  </div>
</div>

{#if picking}
  <MrReviewerPicker state={reviewState} {t} onClose={() => (picking = false)} />
{/if}

<style>
  .inner {
    max-width: 860px;
    padding: var(--space-24) var(--space-24) var(--space-32);
  }

  h3 {
    margin: 0 0 var(--space-16);
    font-size: var(--font-size-xl);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .tag {
    margin-left: var(--space-8);
    padding: 1px var(--space-8);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-strong);
    vertical-align: middle;
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
  }

  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-6) var(--space-16);
    margin: 0 0 var(--space-24);
    font-size: var(--font-size-md);
  }

  dt {
    color: var(--color-text-faint);
  }

  dd {
    margin: 0;
    color: var(--color-text-normal);
  }

  .people {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-16);
  }

  .code {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
  }

  .link {
    padding: 0;
    font: inherit;
    color: var(--color-brand-secondary-end);
    cursor: pointer;
    background: none;
    border: 0;
  }

  .link:hover {
    text-decoration: underline;
  }

  .pipeline {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: var(--space-6);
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
    background: var(--color-signal-your-turn);
  }

  .added {
    color: var(--color-feedback-success);
  }

  .removed {
    color: var(--color-feedback-error);
  }

  .approved {
    margin-left: var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-feedback-success);
  }

  .label {
    margin-right: var(--space-6);
    padding: 1px var(--space-8);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    background: var(--color-surface-hover);
    border-radius: var(--radius-full);
  }

  .description {
    padding-top: var(--space-16);
    font-size: var(--font-size-lg);
    color: var(--color-text-normal);
    border-top: 1px solid var(--color-surface-line);
  }

  .none {
    margin: 0;
    color: var(--color-text-muted);
  }

  .talk {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    margin-top: var(--space-24);
    padding-top: var(--space-16);
    border-top: 1px solid var(--color-surface-line);
  }

  .talk h3 {
    display: flex;
    gap: var(--space-10);
    align-items: baseline;
    margin: 0 0 var(--space-4);
  }

  .talk .open {
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-normal);
    color: var(--color-signal-your-turn);
  }

  .write {
    align-self: flex-start;
  }

  .edit {
    display: inline-flex;
    gap: var(--space-6);
  }

  .small {
    padding: 1px var(--space-8);
    font-size: var(--font-size-sm);
  }
</style>
