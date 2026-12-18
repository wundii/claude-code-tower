<script lang="ts">
  // A diagram large, in the frame of all dialogs: the wheel zooms at the pointer, dragging
  // moves it, + and − zoom, 0 fits it into the room. It is drawn at each size anew, so its
  // lines and letters stay sharp.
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
    <div class="zoom" role="group" aria-label={t('diagram.zoom')}>
      <button
        type="button"
        class="view-button"
        title={t('diagram.smaller')}
        aria-label={t('diagram.smaller')}
        onclick={() => zoomBy(1 / STEP)}
      >
        −
      </button>
      <span class="percent" role="status">{Math.round(zoom * 100)} %</span>
      <button
        type="button"
        class="view-button"
        title={t('diagram.larger')}
        aria-label={t('diagram.larger')}
        onclick={() => zoomBy(STEP)}
      >
        +
      </button>
      <button type="button" class="view-button" onclick={fit}>{t('diagram.fit')}</button>
      <button type="button" class="view-button" onclick={() => void actions.copy()}>
        {actions.copied ? t('diagram.copied') : t('diagram.copy')}
      </button>
      {#if actions.canSave}
        <button type="button" class="view-button" onclick={() => void actions.save()}>
          {t('diagram.save')}
        </button>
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
    <span><kbd>0</kbd> {t('diagram.fit')}</span>
    <span><kbd>Esc</kbd> {t('dialog.close')}</span>
  {/snippet}
</DialogFrame>

<style>
  .zoom {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-left: auto;
  }

  .zoom .view-button {
    min-width: 28px;
  }

  .percent {
    min-width: 48px;
    font-family: var(--font-code);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: center;
    color: var(--color-text-muted);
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
