<script lang="ts">
  // The messages that wait until Claude is done, at the end of the conversation (spec 0003,
  // W1 to W13). Each can be edited and taken back; more than one can be put into another
  // order, by dragging the handle or with the arrow keys on it.
  import { tick, type Snippet } from 'svelte';
  import type { Translate } from './i18n';
  import { insertionIndex, positionAfterMove } from './projectDrag';

  let {
    messages,
    t,
    onWithdraw,
    onMove,
    edited,
    onEdit,
    editor,
  }: {
    messages: string[];
    t: Translate;
    onWithdraw: (index: number, text: string) => void;
    /** `to` is the place in the line without the message. */
    onMove: (index: number, text: string, to: number) => Promise<void>;
    /** The place of the message that is being edited, or `null`. */
    edited: number | null;
    onEdit: (index: number, text: string) => void;
    /** The field that stands in the place of that message. */
    editor: Snippet;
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

  /** The text of the message, and how many images go along with it. */
  function parts(message: string): { text: string; images: number } {
    const marks = /(?:^|\n)\[Image #1\](?: \[Image #\d+\])*$/.exec(message);
    if (marks === null) return { text: message, images: 0 };

    return { text: message.slice(0, marks.index), images: marks[0].split('#').length - 1 };
  }

  /** Where the line shows the dragged message would land. From the start of the drag on: while
   * it would not move, the line stands right above it, at its own place. */
  const landing = $derived.by(() => {
    if (drag === null) return null;
    return positionAfterMove(drag.from, drag.before) === drag.from ? drag.from : drag.before;
  });
</script>

<div class="queue" bind:this={list}>
  <!-- The edited one keeps its field, and the caret in it, when one before it leaves. -->
  {#each messages as message, index (index === edited ? 'edited' : index)}
    {@const { text, images } = parts(message)}
    <div
      class="message"
      class:edited={index === edited}
      class:dragged={drag?.from === index}
      class:before={landing === index}
      class:after={landing === messages.length && index === messages.length - 1}
    >
      {#if index === edited}
        {@render editor()}
      {:else}
        <!-- The edge on the right. Its own element: before and after mark where a message lands. -->
        <span class="edge" aria-hidden="true"></span>
        <span class="hint">
          {#if messages.length > 1}
            <button
              type="button"
              class="handle"
              title={t('console.move_queued')}
              aria-label={t('console.move_queued')}
              onpointerdown={(event) => startDrag(event, index)}
              onpointermove={followDrag}
              onpointerup={endDrag}
              onpointercancel={() => (drag = null)}
              onkeydown={(event) => void onKeydown(event, index, message)}
            >
              <svg aria-hidden="true" width="8" height="12" viewBox="0 0 8 12" fill="currentColor">
                <circle cx="2" cy="2" r="1.1" /><circle cx="6" cy="2" r="1.1" />
                <circle cx="2" cy="6" r="1.1" /><circle cx="6" cy="6" r="1.1" />
                <circle cx="2" cy="10" r="1.1" /><circle cx="6" cy="10" r="1.1" />
              </svg>
            </button>
          {/if}
          <svg
            class="clock"
            aria-hidden="true"
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
          >
            <circle cx="6" cy="6" r="4.9" stroke="currentColor" stroke-width="1.2" />
            <path d="M6 3.2V6l1.9 1.3" stroke="currentColor" stroke-width="1.2" />
          </svg>
          <span>{t('console.queued')}</span>
          <span class="actions">
            {#if edited === null}
              <button
                type="button"
                title={t('console.edit_queued')}
                aria-label={t('console.edit_queued')}
                onclick={() => onEdit(index, message)}
              >
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <path
                    d="M2 12l.6-2.8L9.4 2.4l2.2 2.2-6.8 6.8z"
                    stroke="currentColor"
                    stroke-width="1.2"
                  />
                </svg>
              </button>
            {/if}
            <button
              type="button"
              class="withdraw"
              title={t('console.withdraw_queued')}
              aria-label={t('console.withdraw_queued')}
              onclick={() => onWithdraw(index, message)}
            >
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.3" />
              </svg>
            </button>
          </span>
        </span>
        {#if text !== ''}<div class="text">{text}</div>{/if}
        {#if images > 0}
          <div class="images">
            {#each { length: images } as _, position (position)}
              <span class="image">
                <svg aria-hidden="true" width="13" height="11" viewBox="0 0 13 11" fill="none">
                  <rect x=".6" y=".6" width="11.8" height="9.8" rx="1.6" stroke="currentColor" />
                  <path d="M1.5 8.5l3-3 2.2 2.2 1.8-1.7 3 2.5" stroke="currentColor" />
                  <circle cx="8.8" cy="3.4" r=".9" fill="currentColor" />
                </svg>
                {t('console.attachment.image', { number: `${position + 1}` })}
              </span>
            {/each}
          </div>
        {/if}
      {/if}
    </div>
  {/each}
</div>

<style>
  .queue {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    align-items: flex-end;
  }

  /* Like a sent message, only not yet there: the outline dashed and the edge of Tower's
     colours broken up, both paler. */
  .message {
    position: relative;
    max-width: var(--conversation-width);
    padding: var(--space-6) var(--space-16) var(--space-10) var(--space-16);
    background: linear-gradient(
      270deg,
      color-mix(in srgb, var(--color-brand-primary) var(--tint-hover), transparent),
      transparent 70%
    );
    border: 1px dashed var(--color-surface-line-strong);
    border-right: 0;
    border-radius: var(--radius-lg) 0 0 var(--radius-lg);
    transition:
      background var(--motion-fast) var(--ease),
      border-color var(--motion-fast) var(--ease);
  }

  .edge {
    position: absolute;
    top: -1px;
    right: 0;
    bottom: -1px;
    width: 3px;
    background: linear-gradient(var(--color-brand-primary), var(--color-brand-primary-end));
    border-radius: var(--radius-xs);
    opacity: var(--opacity-muted);
    mask: repeating-linear-gradient(#000 0 6px, transparent 6px 10px);
  }

  .message:hover {
    background: linear-gradient(
      270deg,
      color-mix(in srgb, var(--color-brand-primary) var(--tint-hover), transparent),
      transparent 70%
    );
    border-color: color-mix(in srgb, var(--color-brand-primary) var(--tint-line), transparent);
  }

  /* The field brings a frame of its own. */
  .message.edited {
    width: 100%;
    padding: 0;
    background: none;
    border: 0;
  }

  .text {
    color: var(--color-text-normal);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .images {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-6);
    margin-top: var(--space-6);
  }

  .image {
    display: inline-flex;
    gap: var(--space-6);
    align-items: center;
    padding: 1px var(--space-8);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
  }

  .message.dragged {
    opacity: var(--opacity-disabled);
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
    border-radius: var(--radius-xs);
    box-shadow: var(--glow-sm) var(--color-brand-primary);
  }

  .message.before::before {
    top: -8px;
  }

  .message.after::after {
    bottom: -8px;
  }

  .hint {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-height: 24px;
    margin-bottom: var(--space-2);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .clock {
    flex: none;
    color: var(--color-brand-secondary-end);
  }

  .actions {
    display: flex;
    gap: var(--space-2);
    margin-right: -6px;
    margin-left: auto;
    padding-left: var(--space-16);
  }

  .actions button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: var(--radius-md);
  }

  .actions button:hover,
  .actions button:focus-visible {
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  .actions .withdraw:hover,
  .actions .withdraw:focus-visible {
    color: var(--color-feedback-error);
    background: color-mix(in srgb, var(--color-feedback-error) var(--tint-soft), transparent);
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
    border-radius: var(--radius-sm);
  }

  .handle:active {
    cursor: grabbing;
  }
</style>
