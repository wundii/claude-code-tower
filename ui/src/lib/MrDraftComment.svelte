<script lang="ts">
  // A comment of the user's draft (spec 0027, K3 to K5): not sent yet, so it can be changed,
  // taken out or sent at once. One whose line is gone says so and can be set anew or kept
  // as a comment about the whole merge request.
  import AnswerText from './AnswerText.svelte';
  import type { DraftInReview } from './bridge';
  import type { Translate } from './i18n';
  import MrCommentBox from './MrCommentBox.svelte';
  import type { MrReviewState } from './mrReview.svelte';

  let {
    kept,
    state: review,
    onMove,
    t,
  }: {
    kept: DraftInReview;
    state: MrReviewState;
    /** Sets a comment whose line is gone at lines the user picks next (K5). */
    onMove?: () => void;
    t: Translate;
  } = $props();

  const comment = $derived(kept.comment);
  let editing = $state(false);

  async function save(body: string) {
    if (await review.saveDraft({ ...comment, body })) editing = false;
  }

  async function send(body: string) {
    if (await review.sendComment({ ...comment, body })) editing = false;
  }
</script>

<article class="draft" aria-label={t('mr.unsent.label')}>
  <div class="head">
    <span class="view-pill">{t('mr.unsent.pill')}</span>
    {#if kept.gone}
      <span class="gone">{t('mr.unsent.gone')}</span>
    {/if}
  </div>
  {#if editing}
    <MrCommentBox
      text={comment.body}
      writing={review.writing}
      onDraft={(body) => void save(body)}
      onSend={(body) => void send(body)}
      onCancel={() => (editing = false)}
      {t}
    />
  {:else}
    <AnswerText text={comment.body} {t} emoji />
    <div class="actions">
      <button type="button" class="view-button" onclick={() => (editing = true)}>
        {t('mr.unsent.edit')}
      </button>
      <button
        type="button"
        class="view-button danger"
        disabled={review.writing}
        onclick={() => void review.deleteDraft(comment.id)}
      >
        {t('mr.unsent.delete')}
      </button>
      {#if kept.gone}
        {#if onMove}
          <button type="button" class="view-button" onclick={onMove}>
            {t('mr.unsent.move')}
          </button>
        {/if}
        <button
          type="button"
          class="view-button"
          disabled={review.writing}
          onclick={() => void review.saveDraft({ ...comment, place: null })}
        >
          {t('mr.unsent.general')}
        </button>
      {:else}
        <button
          type="button"
          class="view-button"
          disabled={review.writing}
          onclick={() => void review.sendComment(comment)}
        >
          {t('mr.comment.send_now')}
        </button>
      {/if}
    </div>
  {/if}
</article>

<style>
  .draft {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    padding: var(--space-8) var(--space-12);
    background: color-mix(in srgb, var(--color-signal-your-turn) 7%, var(--color-surface-raised));
    border: 1px dashed
      color-mix(in srgb, var(--color-signal-your-turn) var(--tint-strong), transparent);
    border-radius: var(--radius-lg);
  }

  .draft + :global(.draft),
  .draft + :global(.discussion) {
    margin-top: var(--space-8);
  }

  .head {
    display: flex;
    gap: var(--space-8);
    align-items: center;
  }

  .head .view-pill {
    --tone: var(--color-signal-your-turn);
  }

  .gone {
    font-size: var(--font-size-sm);
    color: var(--color-signal-your-turn);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-6);
  }
</style>
