<script lang="ts" module>
  /** A stretch of the content that is marked, in its own pixels. */
  export interface ScrollMark {
    top: number;
    height: number;
    /** What it stands for: an own message, a change, a hit of the search or a problem. */
    kind: 'own' | 'change' | 'hit' | 'error' | 'warning';
  }
</script>

<script lang="ts">
  // A scroll bar drawn by Tower: the system's bar cannot carry marks. Behind the thumb it shows
  // where something stands, in the conversation the user's own messages, in the editor the
  // changes and the hits of the search. The marks are faint all the time, brighter under the
  // pointer and bright while the bar is held. The thumb is dragged as usual, a press beside it
  // pages.
  import { tick } from 'svelte';

  let {
    view,
    changes,
    marksOf = ownMessages,
    onGrab = () => {},
  }: {
    /** The element that scrolls. */
    view: HTMLElement | undefined;
    /** What is marked in the content. Left out, the user's own messages of a conversation. */
    marksOf?: (view: HTMLElement) => ScrollMark[];
    /** Anything that changes when the marks do, so the marks are measured anew. */
    changes: unknown;
    /** The user takes hold of the bar: a glide to the end stops. */
    onGrab?: () => void;
  } = $props();

  /** The elements of the user's own messages. */
  const OWN = '.sent';
  /** How much of the view one press beside the thumb pages. */
  const PAGE = 0.9;
  const THUMB_MIN = 28;
  const MARK_MIN = 3;

  function ownMessages(shown: HTMLElement): ScrollMark[] {
    return [...shown.querySelectorAll<HTMLElement>(OWN)].map((own) => ({
      top: own.offsetTop,
      height: own.offsetHeight,
      kind: 'own',
    }));
  }

  let track = $state<HTMLDivElement>();
  let thumb = $state({ top: 0, size: 0 });
  let marks = $state<ScrollMark[]>([]);
  let held = $state(false);
  let scrolls = $state(false);
  /** Where the drag of the thumb started. */
  let grab: { y: number; scrollTop: number } | null = null;
  /** The height the marks were measured at. */
  let measuredHeight = -1;

  function measure() {
    if (!view || !track) return;
    const total = view.scrollHeight;
    const height = track.clientHeight;
    measuredHeight = total;
    marks = marksOf(view).map((mark) => ({
      top: (mark.top / total) * height,
      height: Math.max(MARK_MIN, (mark.height / total) * height),
      kind: mark.kind,
    }));
  }

  function place() {
    if (!view || !track) return;
    scrolls = view.scrollHeight > view.clientHeight;
    if (!scrolls) return;
    if (view.scrollHeight !== measuredHeight) measure();

    const height = track.clientHeight;
    const size = Math.max(THUMB_MIN, (view.clientHeight / view.scrollHeight) * height);
    const room = view.scrollHeight - view.clientHeight;
    thumb = { top: (view.scrollTop / room) * (height - size), size };
  }

  $effect(() => {
    void changes;
    void tick().then(() => {
      measuredHeight = -1;
      place();
    });
  });

  $effect(() => {
    const scroller = view;
    if (!scroller) return;
    // Without a ResizeObserver (as in tests) the marks are measured when the height changes.
    const resized =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            measuredHeight = -1;
            place();
          });
    resized?.observe(scroller);
    scroller.addEventListener('scroll', place, { passive: true });
    place();
    return () => {
      resized?.disconnect();
      scroller.removeEventListener('scroll', place);
    };
  });

  function onPointerDown(event: PointerEvent) {
    if (!view || !track || event.button !== 0) return;
    event.preventDefault();
    track.setPointerCapture?.(event.pointerId);
    held = true;
    onGrab();

    const onThumb = (event.target as Element).classList.contains('thumb');
    if (!onThumb) {
      const above = event.clientY < track.getBoundingClientRect().top + thumb.top;
      view.scrollTop += (above ? -1 : 1) * view.clientHeight * PAGE;
    }
    grab = { y: event.clientY, scrollTop: view.scrollTop };
  }

  function onPointerMove(event: PointerEvent) {
    if (!grab || !view || !track) return;
    const ratio =
      (view.scrollHeight - view.clientHeight) / Math.max(1, track.clientHeight - thumb.size);
    view.scrollTop = grab.scrollTop + (event.clientY - grab.y) * ratio;
  }

  function release() {
    grab = null;
    held = false;
  }
</script>

<div
  class="track"
  class:held
  class:scrolls
  bind:this={track}
  aria-hidden="true"
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={release}
  onpointercancel={release}
>
  <div class="marks">
    {#each marks as mark, index (index)}
      <div
        class={['mark', mark.kind]}
        style:top="{mark.top}px"
        style:height="{mark.height}px"
      ></div>
    {/each}
  </div>
  <div class="thumb" style:top="{thumb.top}px" style:height="{thumb.size}px"></div>
</div>

<style>
  .track {
    position: absolute;
    top: 4px;
    right: 3px;
    bottom: 4px;
    z-index: 2;
    display: none;
    width: 10px;
    border-radius: var(--radius-md);
    transition:
      width var(--motion-fast) var(--ease),
      background var(--motion-fast) var(--ease);
  }

  .track.scrolls {
    display: block;
  }

  .track:hover,
  .track.held {
    width: 14px;
    background: color-mix(
      in srgb,
      var(--color-surface-line-strong) var(--tint-selected),
      transparent
    );
  }

  .thumb {
    position: absolute;
    right: 2px;
    left: 2px;
    background: var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    transition: background var(--motion-fast) var(--ease);
  }

  .track:hover .thumb {
    background: color-mix(in srgb, var(--color-surface-line-strong) 70%, var(--color-text-muted));
  }

  .track.held .thumb {
    background: color-mix(in srgb, var(--color-text-normal) var(--tint-selected), transparent);
    outline: 1px solid color-mix(in srgb, var(--color-text-normal) var(--tint-strong), transparent);
  }

  .marks {
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: var(--opacity-disabled);
    transition: opacity var(--motion-fast) var(--ease);
  }

  .track:hover .marks {
    opacity: var(--opacity-muted);
  }

  .track.held .marks {
    opacity: 1;
  }

  .mark {
    position: absolute;
    right: 0;
    left: 0;
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border-radius: var(--radius-xs);
  }

  .mark.change {
    background: var(--color-editor-function);
  }

  .mark.error {
    background: var(--color-feedback-error);
  }

  .mark.warning {
    background: var(--color-signal-your-turn);
  }

  .mark.hit {
    background: var(--color-brand-highlight);
  }
</style>
