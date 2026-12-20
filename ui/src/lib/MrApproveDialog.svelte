<script lang="ts">
  // "Approve …" (spec 0027, A3, A4): a field for a comment and whether it is marked as done
  // at once and whether the draft goes along. An approve always comes from here, never from
  // a single click (ADR 0020).
  import Checkbox from './Checkbox.svelte';
  import DialogFrame from './DialogFrame.svelte';
  import EmojiField from './EmojiField.svelte';
  import type { Translate } from './i18n';
  import type { MrReviewState } from './mrReview.svelte';

  let {
    state: review,
    t,
    onClose,
  }: { state: MrReviewState; t: Translate; onClose: () => void } = $props();

  const drafted = $derived(
    (review.review?.draftComments ?? []).filter((kept) => !kept.gone).length,
  );
  let comment = $state('');
  let field = $state<HTMLTextAreaElement>();

  $effect(() => field?.focus());
  let resolve = $state(true);
  // svelte-ignore state_referenced_locally
  let withDraft = $state(drafted > 0);

  async function approve() {
    if (await review.approve(comment, resolve, withDraft && drafted > 0)) onClose();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void approve();
    }
  }
</script>

<DialogFrame
  name="mr-approve"
  step="m"
  title={t('mr.approve_dialog.title', { reference: review.review?.reference ?? '' })}
  {t}
  {onClose}
>
  <div class="content">
    <div class="field">
      <span>{t('mr.approve_dialog.comment')}</span>
      <EmojiField
        bind:field
        bind:value={comment}
        label={t('mr.approve_dialog.comment')}
        rows={5}
        placeholder={t('mr.approve_dialog.placeholder')}
        onkeydown={onKeydown}
        {t}
      />
    </div>
    <label class="check">
      <Checkbox bind:checked={resolve} />
      {t('mr.approve_dialog.resolve')}
    </label>
    {#if drafted > 0}
      <label class="check">
        <Checkbox bind:checked={withDraft} />
        {t('mr.approve_dialog.draft', { count: `${drafted}` })}
      </label>
    {/if}
  </div>

  {#snippet actions()}
    <button type="button" class="view-button" onclick={onClose}>{t('dialog.cancel')}</button>
    <button
      type="button"
      class="view-button approve"
      disabled={review.writing}
      onclick={() => void approve()}
    >
      {t('mr.approve_dialog.confirm')}
    </button>
  {/snippet}
</DialogFrame>

<style>
  .content {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    padding: var(--space-16) var(--space-16) var(--space-16) var(--space-20);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    color: var(--color-text-muted);
  }

  .check {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    color: var(--color-text-normal);
  }

  .approve:not(:disabled) {
    color: var(--color-text-strong);
    border-color: var(--color-feedback-success);
    background: color-mix(in srgb, var(--color-feedback-success) var(--tint-soft), transparent);
  }
</style>
