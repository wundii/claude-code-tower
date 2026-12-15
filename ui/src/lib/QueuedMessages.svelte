<script lang="ts">
  // The messages that wait until Claude is done, at the end of the conversation (spec 0003,
  // W1 to W7). Each can be taken back; more than one can be put into another order, by
  // dragging the handle or with the arrow keys on it.
  import { tick } from 'svelte';
  import type { Translate } from './i18n';
  import { insertionIndex, positionAfterMove } from './projectDrag';

  let {
    messages,
    t,
    onWithdraw,
    onMove,
  }: {
    messages: string[];
    t: Translate;
    onWithdraw: (index: number, text: string) => void;
    /** `to` is the place in the line without the message. */
    onMove: (index: number, text: string, to: number) => Promise<void>;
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

  /** Whether the dragged message would land somewhere else than where it stands. */
  const moves = $derived(drag !== null && positionAfterMove(drag.from, drag.before) !== drag.from);
</script>

<div class="queue" bind:this={list}>
  {#each messages as text, index (index)}
    <div
      class="message"
      class:dragged={drag?.from === index}
      class:before={moves && drag?.before === index}
      class:after={moves && drag?.before === messages.length && index === messages.length - 1}
    >
      {text}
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
            onkeydown={(event) => void onKeydown(event, index, text)}
          >
            <svg aria-hidden="true" width="8" height="12" viewBox="0 0 8 12" fill="currentColor">
              <circle cx="2" cy="2" r="1.1" /><circle cx="6" cy="2" r="1.1" />
              <circle cx="2" cy="6" r="1.1" /><circle cx="6" cy="6" r="1.1" />
              <circle cx="2" cy="10" r="1.1" /><circle cx="6" cy="10" r="1.1" />
            </svg>
          </button>
        {/if}
        <span>{t('console.queued')}</span>
        <button type="button" class="withdraw" onclick={() => onWithdraw(index, text)}>
          {t('console.withdraw_queued')}
        </button>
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

  /* Takes back a message that waits: plain until it is pointed at. */
  .withdraw {
    text-decoration: underline dotted;
  }

  .withdraw:hover,
  .withdraw:focus-visible {
    text-decoration-style: solid;
  }
</style>
