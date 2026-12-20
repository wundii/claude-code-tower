<script lang="ts">
  // A discussion of a merge request (spec 0027, I1 to I4): its comments with author and time,
  // "Reply", which goes at once, and "Mark as done" or "Open again". Done ones stand folded
  // and pale; outdated ones say so.
  import { withEmoji } from './emoji';
  import AnswerText from './AnswerText.svelte';
  import type { Locale, ReviewDiscussion } from './bridge';
  import type { Translate } from './i18n';
  import { ago } from './inputHistory';
  import MrCommentBox from './MrCommentBox.svelte';
  import type { MrReviewState } from './mrReview.svelte';

  let {
    shown,
    state: review,
    locale,
    t,
  }: { shown: ReviewDiscussion; state: MrReviewState; locale: Locale; t: Translate } = $props();

  const discussion = $derived(shown.discussion);
  const first = $derived(discussion.notes[0]);
  const nowSeconds = $derived(Math.floor(Date.now() / 1000));
  let opened = $state(false);
  let replying = $state(false);
  const folded = $derived(discussion.resolved && !opened);

  function nameOf(author: { user: string; name?: string | null }): string {
    return author.name ?? `@${author.user}`;
  }

  async function reply(body: string) {
    if (await review.reply(discussion.id, body)) replying = false;
  }
</script>

<article
  class="discussion"
  class:resolved={discussion.resolved}
  aria-label={first ? t('mr.discussion.label', { name: nameOf(first.author) }) : undefined}
>
  {#if folded}
    <button type="button" class="folded" aria-expanded="false" onclick={() => (opened = true)}>
      <span class="view-pill done">✓ {t('mr.discussion.resolved')}</span>
      {#if first}
        <strong>{nameOf(first.author)}</strong>
        <span class="excerpt">{withEmoji(first.body.split('\n')[0] ?? '')}</span>
      {/if}
      {#if discussion.notes.length > 1}
        <span class="more">
          {t('mr.discussion.answers', { count: `${discussion.notes.length - 1}` })}
        </span>
      {/if}
    </button>
  {:else}
    {#if shown.outdated}
      <span class="view-pill outdated">{t('mr.discussion.outdated')}</span>
    {/if}
    {#each discussion.notes as note (note.id)}
      <div class="note">
        <div class="who">
          <strong>{nameOf(note.author)}</strong>
          <span class="when">{ago(note.createdSeconds, nowSeconds, locale)}</span>
        </div>
        <AnswerText text={note.body} {t} emoji />
      </div>
    {/each}
    {#if replying}
      <MrCommentBox
        sendOnly
        writing={review.writing}
        onSend={(body) => void reply(body)}
        onCancel={() => (replying = false)}
        {t}
      />
    {:else}
      <div class="actions">
        <button type="button" class="view-button" onclick={() => (replying = true)}>
          {t('mr.comment.reply')}
        </button>
        {#if discussion.resolvable}
          <button
            type="button"
            class="view-button"
            disabled={review.writing}
            onclick={() => void review.resolve(discussion.id, !discussion.resolved)}
          >
            {discussion.resolved ? t('mr.discussion.reopen') : t('mr.discussion.resolve')}
          </button>
        {/if}
        {#if discussion.resolved}
          <button type="button" class="view-button" onclick={() => (opened = false)}>
            {t('mr.discussion.fold')}
          </button>
        {/if}
      </div>
    {/if}
  {/if}
</article>

<style>
  .discussion {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    padding: var(--space-8) var(--space-12);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .discussion + :global(.discussion),
  .discussion + :global(.draft) {
    margin-top: var(--space-8);
  }

  .resolved {
    opacity: var(--opacity-muted);
  }

  .folded {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-width: 0;
    padding: 0;
    font: inherit;
    color: var(--color-text-normal);
    text-align: left;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .excerpt {
    overflow: hidden;
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .more {
    flex: none;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .done {
    --tone: var(--color-feedback-success);
  }

  .outdated {
    --tone: var(--color-signal-your-turn);

    align-self: flex-start;
  }

  .note + .note {
    padding-top: var(--space-8);
    border-top: 1px solid var(--color-surface-line);
  }

  .who {
    display: flex;
    gap: var(--space-8);
    align-items: baseline;
    margin-bottom: var(--space-2);
  }

  .who strong {
    color: var(--color-text-strong);
  }

  .when {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .actions {
    display: flex;
    gap: var(--space-6);
  }
</style>
