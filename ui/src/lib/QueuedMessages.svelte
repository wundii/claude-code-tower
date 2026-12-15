<script lang="ts">
  // The messages that wait until Claude is done, at the end of the conversation (spec 0003,
  // W1 to W11). Each can be edited and taken back; more than one can be put into another
  // order, by dragging the handle or with the arrow keys on it.
  import { tick } from 'svelte';
  import type { Translate } from './i18n';
  import { insertionIndex, positionAfterMove } from './projectDrag';

  let {
    messages,
    t,
    onWithdraw,
    onMove,
    edited,
    editedText = $bindable(),
    onEdit,
    onSave,
    onLeave,
  }: {
    messages: string[];
    t: Translate;
    onWithdraw: (index: number, text: string) => void;
    /** `to` is the place in the line without the message. */
    onMove: (index: number, text: string, to: number) => Promise<void>;
    /** The place of the message that is being edited, or `null`. */
    edited: number | null;
    /** What the user made of it so far. */
    editedText: string;
    onEdit: (index: number, text: string) => void;
    onSave: () => void;
    onLeave: () => void;
  } = $props();

  let list = $state<HTMLDivElement>();
  /** The message that is being dragged and before which one it would land. Display only. */
  let drag = $state<{ from: number; text: string; before: number } | null>(null);

  // While Claude works the session changes all the time, its line mostly not.
  const line = $derived(JSON.stringify(messages));

  // Claude got one meanwhile, or another came: the places are no longer those of the start.
  $effect(() => {
    void line;
    drag = null;
  });

  function rows(): HTMLElement[] {
    return [...(list?.querySelectorAll<HTMLElement>(':scope > .message') ?? [])];
  }

  function startDrag(event: PointerEvent & { currentTarget: HTMLElement }, from: number) {
    const text = messages[from];
    if (event.button !== 0 || text === undefined) return;

    // Escape goes to the handle, the pointer too, wherever it moves.
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag = { from, text, before: from };
  }

  function followDrag(event: PointerEvent) {
    if (drag === null) return;

    const extents = rows().map((row) => row.getBoundingClientRect());
    drag.before = insertionIndex(event.clientY, extents);
  }

  function endDrag() {
    if (drag === null) return;
    const { from, text, before } = drag;
    drag = null;

    const to = positionAfterMove(from, before);
    if (to !== from) void onMove(from, text, to);
  }

  async function onKeydown(event: KeyboardEvent, from: number, text: string) {
    if (event.key === 'Escape' && drag !== null) {
      event.stopPropagation();
      drag = null;
      return;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;

    event.preventDefault();
    const to = event.key === 'ArrowUp' ? from - 1 : from + 1;
    if (to < 0 || to >= messages.length) return;

    await onMove(from, text, to);
    // The keyboard stays with the message.
    await tick();
    rows()[to]?.querySelector<HTMLElement>('.handle')?.focus();
  }

  const blank = $derived(editedText.trim() === '');

  // As in the field to write in: Enter is done, Shift+Enter makes a new line.
  function onEditKeydown(event: KeyboardEvent) {
    if (event.isComposing) return;

    if (event.key === 'Escape') {
      event.stopPropagation();
      onLeave();
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!blank) onSave();
    }
  }

  function startWriting(field: HTMLTextAreaElement) {
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }

  /** Whether the dragged message would land somewhere else than where it stands. */
  const moves = $derived(drag !== null && positionAfterMove(drag.from, drag.before) !== drag.from);
</script>

<div class="queue" bind:this={list}>
  <!-- The edited one keeps its field, and the caret in it, when one before it leaves. -->
  {#each messages as text, index (index === edited ? 'edited' : index)}
    <div
      class="message"
      class:edited={index === edited}
      class:dragged={drag?.from === index}
      class:before={moves && drag?.before === index}
      class:after={moves && drag?.before === messages.length && index === messages.length - 1}
    >
      {#if index === edited}
        <!-- The text behind the field makes it as large as what is written in it. -->
        <div class="writing" data-text={editedText}>
          <textarea
            rows="1"
            aria-label={t('console.edit_queued_field')}
            bind:value={editedText}
            onkeydown={onEditKeydown}
            {@attach startWriting}></textarea>
        </div>
      {:else}
        {text}
      {/if}
      <span class="hint">
        {#if messages.length > 1 && index !== edited}
          <button
            type="button"
            class="handle"
            title={t('console.move_queued')}
            aria-label={t('console.move_queued')}
            onpointerdown={(event) => startDrag(event, index)}
            onpointermove={followDrag}
            onpointerup={endDrag}
            onpointercancel={() => (drag = null)}
            onkeydown={(event) => void onKeydown(event, index, text)}
          >
            <svg aria-hidden="true" width="8" height="12" viewBox="0 0 8 12" fill="currentColor">
              <circle cx="2" cy="2" r="1.1" /><circle cx="6" cy="2" r="1.1" />
              <circle cx="2" cy="6" r="1.1" /><circle cx="6" cy="6" r="1.1" />
              <circle cx="2" cy="10" r="1.1" /><circle cx="6" cy="10" r="1.1" />
            </svg>
          </button>
        {/if}
        {#if index === edited}
          <span>{t('console.edit_queued_hint')}</span>
          <button type="button" class="action" disabled={blank} onclick={onSave}>
            {t('console.save_queued')}
          </button>
          <button type="button" class="action" onclick={onLeave}>{t('dialog.cancel')}</button>
        {:else}
          <span>{t('console.queued')}</span>
          {#if edited === null}
            <button type="button" class="action" onclick={() => onEdit(index, text)}>
              {t('console.edit_queued')}
            </button>
          {/if}
          <button type="button" class="action" onclick={() => onWithdraw(index, text)}>
            {t('console.withdraw_queued')}
          </button>
        {/if}
      </span>
    </div>
  {/each}
</div>

<style>
  .queue {
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: flex-end;
  }

  .message {
    position: relative;
    max-width: var(--conversation-width);
    padding: 8px 14px;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    color: var(--color-text-strong);
    background: linear-gradient(
      120deg,
      color-mix(in srgb, var(--color-brand-secondary) 35%, transparent),
      color-mix(in srgb, var(--color-brand-secondary-end) 20%, transparent)
    );
    border: 1px dashed color-mix(in srgb, var(--color-brand-secondary) 60%, transparent);
    border-radius: 10px 10px 2px 10px;
    opacity: 0.6;
  }

  .message.edited {
    min-width: min(420px, 100%);
    white-space: normal;
    border-style: solid;
    opacity: 1;
  }

  .writing {
    display: grid;
  }

  .writing::after {
    visibility: hidden;
    content: attr(data-text) ' ';
  }

  .writing::after,
  textarea {
    grid-area: 1 / 1;
    min-width: 0;
    padding: 0;
    font: inherit;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  textarea {
    overflow: hidden;
    color: inherit;
    resize: none;
    background: none;
    border: 0;
    outline: none;
  }

  button:disabled {
    cursor: default;
    opacity: 0.4;
  }

  .message.dragged {
    opacity: 0.3;
  }

  /* Where the dragged message would land, in the middle of the gap. */
  .message.before::before,
  .message.after::after {
    position: absolute;
    right: 0;
    left: 0;
    height: 2px;
    content: '';
    background: var(--color-brand-primary);
    border-radius: 1px;
    box-shadow: 0 0 6px var(--color-brand-primary);
  }

  .message.before::before {
    top: -8px;
  }

  .message.after::after {
    bottom: -8px;
  }

  .hint {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-top: 4px;
    font-size: 11px;
    color: var(--color-text-muted);
  }

  button {
    padding: 0;
    font: inherit;
    color: var(--color-text-muted);
    cursor: pointer;
    background: none;
    border: 0;
  }

  button:hover,
  button:focus-visible {
    color: var(--color-text-strong);
  }

  .handle {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    margin-left: -5px;
    touch-action: none;
    cursor: grab;
    user-select: none;
    border-radius: 4px;
  }

  .handle:active {
    cursor: grabbing;
  }

  /* What can be done with a message that waits: plain until it is pointed at. */
  .action {
    text-decoration: underline dotted;
  }

  .action:hover,
  .action:focus-visible {
    text-decoration-style: solid;
  }
</style>
