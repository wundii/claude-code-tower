<script lang="ts">
  // The field for a comment in a review (spec 0027, K1 to K4): Markdown, with "Suggestion"
  // for the picked code, into the draft or sent at once. Ctrl+Enter puts it into the draft,
  // Escape gives up.
  import EmojiField from './EmojiField.svelte';
  import type { Translate } from './i18n';

  let {
    text = '',
    suggestion = null,
    writing = false,
    sendOnly = false,
    onDraft,
    onSend,
    onCancel,
    t,
  }: {
    /** What the field starts with: a comment of the draft that is changed. */
    text?: string;
    /** The code of the picked lines, for "Suggestion" (K2); `null` where there is none. */
    suggestion?: string | null;
    /** Something is being written; the buttons wait. */
    writing?: boolean;
    /** An answer: it goes at once, there is no draft (I2). */
    sendOnly?: boolean;
    onDraft?: (body: string) => void;
    onSend: (body: string) => void;
    onCancel: () => void;
    t: Translate;
  } = $props();

  // svelte-ignore state_referenced_locally
  let body = $state(text);
  let field = $state<HTMLTextAreaElement>();
  const empty = $derived(body.trim() === '');

  $effect(() => field?.focus({ preventScroll: true }));

  function suggest() {
    if (suggestion === null) return;
    const block = '```suggestion\n' + suggestion + '\n```';
    body = body.trim() === '' ? block : `${body.trimEnd()}\n\n${block}`;
    field?.focus();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !empty) {
      event.preventDefault();
      if (sendOnly || !onDraft) onSend(body);
      else onDraft(body);
    }
  }
</script>

<div class="box">
  <EmojiField
    bind:field
    bind:value={body}
    label={sendOnly ? t('mr.comment.reply_field') : t('mr.comment.field')}
    placeholder={sendOnly ? t('mr.comment.reply_placeholder') : t('mr.comment.placeholder')}
    onkeydown={onKeydown}
    {t}
  />
  <div class="actions">
    {#if suggestion !== null}
      <button type="button" class="view-button" onclick={suggest}>
        {t('mr.comment.suggestion')}
      </button>
    {/if}
    <span class="hint">{t('mr.comment.markdown')}</span>
    <span class="spacer"></span>
    <button type="button" class="view-button" onclick={onCancel}>
      {t('mr.comment.cancel')}
    </button>
    {#if sendOnly || !onDraft}
      <button
        type="button"
        class="view-button main"
        disabled={empty || writing}
        onclick={() => onSend(body)}
      >
        {sendOnly ? t('mr.comment.reply') : t('mr.comment.send_now')}
      </button>
    {:else}
      <button
        type="button"
        class="view-button"
        disabled={empty || writing}
        onclick={() => onSend(body)}
      >
        {t('mr.comment.send_now')}
      </button>
      <button
        type="button"
        class="view-button main"
        disabled={empty || writing}
        onclick={() => onDraft(body)}
      >
        {t('mr.comment.to_draft')}
      </button>
    {/if}
  </div>
</div>

<style>
  .box {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-6);
    align-items: center;
  }

  .hint {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .spacer {
    flex: 1;
  }

  .main:not(:disabled) {
    color: var(--color-text-strong);
    border-color: var(--color-brand-primary);
    background: color-mix(in srgb, var(--color-brand-primary) var(--tint-soft), transparent);
  }
</style>
