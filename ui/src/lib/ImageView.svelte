<script lang="ts">
  // A picture in the viewer (spec 0013, B1 to B9): large in the middle, to zoom and to move,
  // with its measures above and the other pictures of its folder as a strip below.
  import type { FileView, Locale } from './bridge';
  import type { Translate } from './i18n';
  import { ImageZoomState, ZOOM_STEP } from './imageZoom.svelte';

  type Picture = Extract<FileView, { kind: 'image' }>;

  let {
    picture,
    locale,
    t,
    onShow,
    loadThumb,
  }: {
    picture: Picture;
    locale: Locale;
    t: Translate;
    /** Shows another picture of the folder. */
    onShow: (path: string) => void;
    /** A picture of the folder as a URL to draw, or `null` if it cannot be shown. */
    loadThumb: (path: string) => Promise<string | null>;
  } = $props();

  const zoom = new ImageZoomState();

  let stageWidth = $state(0);
  let stageHeight = $state(0);
  /** The measures of the picture itself, once it is drawn. */
  let natural = $state<{ width: number; height: number } | null>(null);
  let dragging = $state(false);

  // Another picture starts fitted, and its measures are not known yet.
  $effect(() => {
    void picture.path;
    zoom.fit();
    natural = null;
  });

  /** The room a fitted picture keeps to the edges of the stage, in pixels. */
  const FIT_MARGIN = 20;

  /** The scale at which all of the picture is to be seen. A small picture is not blown up. */
  const fitScale = $derived(
    natural && natural.width > 0 && natural.height > 0 && stageWidth > 0 && stageHeight > 0
      ? Math.min(
          Math.max(stageWidth - 2 * FIT_MARGIN, 1) / natural.width,
          Math.max(stageHeight - 2 * FIT_MARGIN, 1) / natural.height,
          1,
        )
      : 1,
  );
  const shownScale = $derived(zoom.scale ?? fitScale);

  /**
   * A length on whole pixels of the screen. A picture that starts or ends between two of
   * them is smeared over both and looks blurred; on whole pixels it stays sharp.
   */
  function onPixels(length: number): number {
    const ratio =
      typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
    return Math.round(length * ratio) / ratio;
  }

  /** Where the picture lies on the stage: in the middle, moved by the user. */
  const placed = $derived(
    natural
      ? (() => {
          const width = onPixels(natural.width * shownScale);
          const height = onPixels(natural.height * shownScale);
          return {
            width,
            height,
            left: onPixels((stageWidth - width) / 2 + zoom.x),
            top: onPixels((stageHeight - height) / 2 + zoom.y),
          };
        })()
      : null,
  );

  const percent = $derived(
    new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
      shownScale,
    ),
  );

  const BYTES_PER_KILOBYTE = 1000;
  const BYTES_PER_MEGABYTE = 1_000_000;

  /** The size of the file in the unit people read it in. */
  const size = $derived.by(() => {
    const [unit, amount] =
      picture.bytes >= BYTES_PER_MEGABYTE
        ? ['megabyte', picture.bytes / BYTES_PER_MEGABYTE]
        : picture.bytes >= BYTES_PER_KILOBYTE
          ? ['kilobyte', picture.bytes / BYTES_PER_KILOBYTE]
          : ['byte', picture.bytes];

    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit,
      maximumFractionDigits: 1,
    }).format(amount);
  });

  const info = $derived(
    natural
      ? t('file.image.info', {
          width: `${natural.width}`,
          height: `${natural.height}`,
          size,
          format: picture.format,
        })
      : `${size} · ${picture.format}`,
  );

  const position = $derived(picture.siblings.indexOf(picture.path));

  function step(by: -1 | 1) {
    const next = picture.siblings[position + by];
    if (position >= 0 && next !== undefined) onShow(next);
  }

  function nameOf(path: string): string {
    return path.split('/').pop() ?? path;
  }

  /** Loads a picture of the strip once it comes into sight: a folder can hold hundreds. */
  function whenInSight(node: HTMLElement, load: () => void) {
    if (typeof IntersectionObserver === 'undefined') {
      load();
      return {};
    }

    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;

      observer.disconnect();
      load();
    });
    observer.observe(node);

    return { destroy: () => observer.disconnect() };
  }

  /** The URLs of the strip's pictures that were asked for, by their path. */
  let thumbs = $state<Record<string, string | null>>({});

  function loadThumbOf(path: string) {
    if (path in thumbs) return;

    thumbs[path] = null;
    void loadThumb(path).then((url) => (thumbs[path] = url));
  }

  let current = $state<HTMLElement>();

  // The picture that is shown stays in sight in the strip.
  $effect(() => {
    void picture.path;
    current?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  });
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'ArrowLeft') step(-1);
    if (event.key === 'ArrowRight') step(1);
  }}
/>

<div class="picture">
  <div class="tools">
    <span class="info">{info}</span>
    <span class="spacer"></span>
    <span class="percent">{percent}</span>
    <div class="sizes" role="group">
      <button type="button" aria-pressed={zoom.fitted} onclick={() => zoom.fit()}>
        {t('file.image.fit')}
      </button>
      <button type="button" aria-pressed={zoom.scale === 1} onclick={() => zoom.actual()}>
        {t('file.image.actual')}
      </button>
    </div>
  </div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="stage"
    class:movable={!zoom.fitted}
    class:dragging
    bind:clientWidth={stageWidth}
    bind:clientHeight={stageHeight}
    onwheel={(event) => {
      event.preventDefault();
      zoom.zoom(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, shownScale);
    }}
    onpointerdown={(event) => {
      if (zoom.fitted) return;

      dragging = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }}
    onpointermove={(event) => {
      if (dragging) zoom.pan(event.movementX, event.movementY);
    }}
    onpointerup={() => (dragging = false)}
    onpointercancel={() => (dragging = false)}
    ondblclick={() => (zoom.fitted ? zoom.actual() : zoom.fit())}
  >
    <img
      src={picture.data}
      alt={nameOf(picture.path)}
      draggable="false"
      class:placed={placed !== null}
      style:width={placed ? `${placed.width}px` : null}
      style:height={placed ? `${placed.height}px` : null}
      style:left={placed ? `${placed.left}px` : null}
      style:top={placed ? `${placed.top}px` : null}
      onload={(event) => {
        const image = event.currentTarget as HTMLImageElement;
        natural = { width: image.naturalWidth, height: image.naturalHeight };
      }}
    />
  </div>

  {#if picture.siblings.length > 1}
    <ul class="strip" aria-label={t('file.image.strip')}>
      {#each picture.siblings as sibling (sibling)}
        {@const shown = sibling === picture.path}
        <li>
          {#if shown}
            <button
              type="button"
              class="thumb"
              aria-current="true"
              title={nameOf(sibling)}
              aria-label={t('file.image.show', { name: nameOf(sibling) })}
              bind:this={current}
            >
              <img src={picture.data} alt="" draggable="false" />
            </button>
          {:else}
            <button
              type="button"
              class="thumb"
              title={nameOf(sibling)}
              aria-label={t('file.image.show', { name: nameOf(sibling) })}
              onclick={() => onShow(sibling)}
              use:whenInSight={() => loadThumbOf(sibling)}
            >
              {#if thumbs[sibling]}
                <img src={thumbs[sibling]} alt="" draggable="false" />
              {/if}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .picture {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .tools {
    flex: none;
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 8px 16px;
    font-family: var(--font-code);
    font-size: 12px;
    color: var(--color-text-muted);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .spacer {
    flex: 1;
  }

  .percent {
    min-width: 46px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .sizes {
    display: flex;
    gap: 4px;
  }

  .sizes button {
    padding: 3px 10px;
    font: inherit;
    font-family: var(--font-ui, inherit);
    color: var(--color-text-muted);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 999px;
    cursor: pointer;
  }

  .sizes button:hover,
  .sizes button[aria-pressed='true'] {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  .sizes button[aria-pressed='true'] {
    background: color-mix(in srgb, var(--color-brand-secondary) 35%, transparent);
  }

  /* The picture lies on a dark ground, whatever the theme of the editor is: its colours
     are judged best without a bright frame around them. */
  .stage {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: var(--color-surface-ink);
    touch-action: none;
  }

  .stage.movable {
    cursor: grab;
  }

  .stage.dragging {
    cursor: grabbing;
  }

  /* Until its measures are known, the picture stands in the middle by itself. */
  .stage img {
    position: absolute;
    top: 50%;
    left: 50%;
    max-width: none;
    user-select: none;
    translate: -50% -50%;
  }

  /* Then it lies on whole pixels (see onPixels): a shift by half its size would not. */
  .stage img.placed {
    translate: none;
  }

  .strip {
    flex: none;
    display: flex;
    gap: 8px;
    margin: 0;
    padding: 10px 16px;
    overflow-x: auto;
    list-style: none;
    border-top: 1px solid var(--color-surface-line);
  }

  .thumb {
    position: relative;
    display: block;
    box-sizing: border-box;
    width: 76px;
    height: 56px;
    padding: 0;
    overflow: hidden;
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 6px;
    opacity: 0.6;
    cursor: pointer;
  }

  .thumb:hover,
  .thumb[aria-current='true'] {
    opacity: 1;
  }

  .thumb[aria-current='true'] {
    border-color: var(--color-brand-secondary);
    box-shadow: 0 0 0 1px var(--color-brand-secondary);
  }

  .thumb img {
    position: absolute;
    inset: 3px;
    width: calc(100% - 6px);
    height: calc(100% - 6px);
    object-fit: contain;
  }
</style>
