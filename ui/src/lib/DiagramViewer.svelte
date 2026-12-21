<script lang="ts">
  // A diagram large, in the frame of all dialogs: the wheel zooms at the pointer, dragging
  // moves it, + and − zoom, 0 fits it into the room. It is drawn at each size anew, so its
  // lines and letters stay sharp.
  import Button from './Button.svelte';
  import { untrack } from 'svelte';
  import type { DiagramActions } from './diagramActions.svelte';
  import DialogFrame from './DialogFrame.svelte';
  import type { Translate } from './i18n';
  import type { Diagram } from './mermaid';

  let {
    diagram,
    actions,
    t,
    onClose,
  }: { diagram: Diagram; actions: DiagramActions; t: Translate; onClose: () => void } = $props();

  const LEAST = 0.1;
  const MOST = 8;
  const STEP = 1.25;

  let stage = $state<HTMLDivElement>();
  let zoom = $state(1);
  let x = $state(0);
  let y = $state(0);
  let dragged: { x: number; y: number } | null = null;

  /** The diagram as large as the room allows, in its middle. */
  function fit() {
    if (!stage) return;
    const room = stage.getBoundingClientRect();
    const scale = Math.min(room.width / diagram.width, room.height / diagram.height) * 0.92;
    zoom = Math.min(MOST, Math.max(LEAST, Number.isFinite(scale) && scale > 0 ? scale : 1));
    x = (room.width - diagram.width * zoom) / 2;
    y = (room.height - diagram.height * zoom) / 2;
  }

  /** Zooms by `factor`, keeping the point at `at` (in the room) where it is. */
  function zoomBy(factor: number, at?: { x: number; y: number }) {
    const room = stage?.getBoundingClientRect();
    const point = at ?? { x: (room?.width ?? 0) / 2, y: (room?.height ?? 0) / 2 };
    const next = Math.min(MOST, Math.max(LEAST, zoom * factor));
    x = point.x - ((point.x - x) * next) / zoom;
    y = point.y - ((point.y - y) * next) / zoom;
    zoom = next;
  }

  // Fitted once the room is there; zooming afterwards does not fit it again.
  $effect(() => {
    if (stage) untrack(fit);
  });

  // Not passive: the wheel zooms the diagram, not the page behind it.
  $effect(() => {
    const room = stage;
    if (!room) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = room.getBoundingClientRect();
      zoomBy(event.deltaY < 0 ? 1.12 : 1 / 1.12, {
        x: event.clientX - box.left,
        y: event.clientY - box.top,
      });
    };
    room.addEventListener('wheel', onWheel, { passive: false });
    return () => room.removeEventListener('wheel', onWheel);
  });

  function onKeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === '+' || event.key === '=') zoomBy(STEP);
    else if (event.key === '-') zoomBy(1 / STEP);
    else if (event.key === '0') fit();
    else return;
    event.preventDefault();
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    dragged = { x: event.clientX - x, y: event.clientY - y };
    stage?.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: PointerEvent) {
    if (!dragged) return;
    x = event.clientX - dragged.x;
    y = event.clientY - dragged.y;
  }
</script>

<svelte:window onkeydown={onKeydown} />

<DialogFrame name="diagram" step="xl" title={t('console.code.diagram')} {t} {onClose}>
  {#snippet head()}
    <div class="tools">
      <div class="zoom" role="group" aria-label={t('diagram.zoom')}>
        <button
          type="button"
          title={t('diagram.smaller')}
          aria-label={t('diagram.smaller')}
          onclick={() => zoomBy(1 / STEP)}
        >
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M2 6h8" stroke="currentColor" stroke-width="1.6" />
          </svg>
        </button>
        <button
          type="button"
          class="percent"
          title={t('diagram.actual')}
          aria-label={t('diagram.actual')}
          onclick={() => zoomBy(1 / zoom)}
        >
          <span role="status">{Math.round(zoom * 100)} %</span>
        </button>
        <button
          type="button"
          title={t('diagram.larger')}
          aria-label={t('diagram.larger')}
          onclick={() => zoomBy(STEP)}
        >
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M2 6h8M6 2v8" stroke="currentColor" stroke-width="1.6" />
          </svg>
        </button>
      </div>
      <Button variant="quiet" icon label={t('diagram.fit')} onclick={fit}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M2 5V2h3M9 2h3v3M12 9v3H9M5 12H2V9" stroke="currentColor" stroke-width="1.5" />
        </svg>
      </Button>
      <span class="divider" aria-hidden="true"></span>
      <Button
        variant="quiet"
        icon
        tone={actions.copied ? 'success' : undefined}
        label={actions.copied ? t('diagram.copied') : t('diagram.copy')}
        onclick={() => void actions.copy()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          {#if actions.copied}
            <path d="M2.5 7.5l3 3 6-7" stroke="currentColor" stroke-width="1.6" />
          {:else}
            <rect x="2" y="2.5" width="10" height="9" rx="1.5" stroke="currentColor" />
            <path d="M2.5 10l3-3 2.5 2.5 1.5-1.5 2 2" stroke="currentColor" />
            <circle cx="9.3" cy="5.3" r="0.9" fill="currentColor" />
          {/if}
        </svg>
      </Button>
      <Button
        variant="quiet"
        icon
        tone={actions.sourceCopied ? 'success' : undefined}
        label={actions.sourceCopied ? t('diagram.source_copied') : t('diagram.copy_source')}
        onclick={() => void actions.copySource()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          {#if actions.sourceCopied}
            <path d="M2.5 7.5l3 3 6-7" stroke="currentColor" stroke-width="1.6" />
          {:else}
            <path
              d="M4.5 4L1.5 7l3 3M9.5 4l3 3-3 3M8 2.5l-2 9"
              stroke="currentColor"
              stroke-width="1.3"
            />
          {/if}
        </svg>
      </Button>
      {#if actions.canSave}
        <Button variant="quiet" icon label={t('diagram.save')} onclick={() => void actions.save()}>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M7 2v7M4 6l3 3 3-3M2.5 11.5h9" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </Button>
      {/if}
    </div>
  {/snippet}

  <div
    class="stage"
    role="img"
    aria-label={t('console.code.diagram')}
    bind:this={stage}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={() => (dragged = null)}
    onpointercancel={() => (dragged = null)}
  >
    <div
      class="paper"
      style:width="{diagram.width * zoom}px"
      style:height="{diagram.height * zoom}px"
      style:transform="translate({x}px, {y}px)"
    >
      <!-- The SVG comes from Mermaid with `stricter`: no script, no links to other sites. -->
      <!-- eslint-disable-next-line svelte/no-at-html-tags -->
      {@html diagram.svg}
    </div>
  </div>

  {#snippet hints()}
    <span><kbd>{t('diagram.key_wheel')}</kbd> {t('diagram.key_zoom')}</span>
    <span><kbd>{t('diagram.key_drag')}</kbd> {t('diagram.key_move')}</span>
  {/snippet}
</DialogFrame>

<style>
  .tools {
    display: flex;
    gap: var(--space-4);
    align-items: center;
    margin-left: auto;
  }

  /* Smaller, the share, larger: one control. */
  .zoom {
    display: flex;
    align-items: stretch;
    height: 30px;
    margin-right: var(--space-4);
    overflow: hidden;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .zoom button {
    display: grid;
    place-items: center;
    min-width: 30px;
    padding: 0 var(--space-8);
    font: inherit;
    color: var(--color-text-muted);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .zoom button:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  .zoom .percent {
    min-width: 58px;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    border-inline: 1px solid var(--color-surface-line-strong);
  }

  .divider {
    width: 1px;
    height: 18px;
    margin: 0 var(--space-4);
    background: var(--color-surface-line-strong);
  }

  .stage {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    cursor: grab;
    background: var(--color-surface-panel);
    touch-action: none;
  }

  .stage:active {
    cursor: grabbing;
  }

  .paper {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
  }

  .paper :global(svg) {
    display: block;
    width: 100%;
    height: 100%;
    max-width: none !important;
  }

  .paper :global(a) {
    pointer-events: none;
  }
</style>
