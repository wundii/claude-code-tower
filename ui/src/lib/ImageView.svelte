<script lang="ts">
  // A picture in the viewer (spec 0013, B1 to B9): large in the middle, to zoom and to move,
  // with its measures above and the other pictures of its folder as a strip below.
  import { byteSize } from './byteSize';
  import type { FileView, Locale } from './bridge';
  import Button from './Button.svelte';
  import FilterRail from './FilterRail.svelte';
  import type { Translate } from './i18n';
  import { ImageZoomState, ZOOM_STEP } from './imageZoom.svelte';
  import { whenInSight } from './inSight';

  type Picture = Extract<FileView, { kind: 'image' }>;

  let {
    picture,
    locale,
    t,
    onShow,
    loadThumb,
    group = [],
  }: {
    picture: Picture;
    locale: Locale;
    t: Translate;
    /** Shows another picture of the folder. */
    onShow: (path: string) => void;
    /** A picture of the folder as a URL to draw, or `null` if it cannot be shown. */
    loadThumb: (path: string) => Promise<string | null>;
    /**
     * The pictures this one stands together with in the conversation, by their whole paths.
     * With more than one the strip shows either them or the folder.
     */
    group?: string[];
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

  const size = $derived(byteSize(picture.bytes, locale));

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

  /** Opened from a group of the conversation: the strip can show it instead of the folder. */
  const grouped = $derived(group.length > 1);
  /** What the strip shows and the arrows leaf through. A group counts first. */
  let within = $state<'group' | 'folder'>('group');
  // Opened anew from the conversation, the strip starts with the group again.
  $effect(() => {
    void group;
    within = 'group';
  });
  // A picture of the folder that is not in the group can only be leafed from the folder.
  const inGroup = $derived(grouped && within === 'group' && group.includes(picture.path));
  const leafed = $derived(inGroup ? group : picture.siblings);

  const position = $derived(leafed.indexOf(picture.path));

  function step(by: -1 | 1) {
    const next = leafed[position + by];
    if (position >= 0 && next !== undefined) onShow(next);
  }

  /** Back to the group: from a picture outside of it, to the first one of the group. */
  function showGroup() {
    within = 'group';
    const first = group[0];
    if (!group.includes(picture.path) && first !== undefined) onShow(first);
  }

  function nameOf(path: string): string {
    return path.split('/').pop() ?? path;
  }

  /**
   * The URLs of the strip's pictures that were asked for, by their path. Each is loaded once
   * it comes into sight: a folder can hold hundreds.
   */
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
    // In a field the arrows move the caret.
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea')) return;

    if (event.key === 'ArrowLeft') step(-1);
    if (event.key === 'ArrowRight') step(1);
  }}
/>

<div class="picture">
  <div class="tools">
    <span class="info">{info}</span>
    <span class="spacer"></span>
    <span class="percent">{percent}</span>
    <FilterRail>
      <Button filter pressed={zoom.fitted} onclick={() => zoom.fit()}>
        {t('file.image.fit')}
      </Button>
      <Button filter pressed={zoom.scale === 1} onclick={() => zoom.actual()}>
        {t('file.image.actual')}
      </Button>
    </FilterRail>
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

  {#if grouped}
    <div class="within">
      <FilterRail>
        <Button filter size="sm" pressed={inGroup} count={group.length} onclick={showGroup}>
          {t('views.conversation')}
        </Button>
        <Button
          filter
          size="sm"
          pressed={!inGroup}
          count={picture.siblings.length}
          onclick={() => (within = 'folder')}
        >
          {t('file.image.strip')}
        </Button>
      </FilterRail>
    </div>
  {/if}
  {#if leafed.length > 1}
    <ul class="strip" class:below={grouped} aria-label={t('file.image.strip')}>
      {#each leafed as sibling (sibling)}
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
    gap: var(--space-12);
    align-items: center;
    padding: var(--space-8) var(--space-16);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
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
    gap: var(--space-8);
    margin: 0;
    padding: var(--space-10) var(--space-16);
    overflow-x: auto;
    list-style: none;
    border-top: 1px solid var(--color-surface-line);
  }

  /* The choice between the group of the conversation and the folder, above the strip. */
  .within {
    flex: none;
    display: flex;
    padding: var(--space-8) var(--space-8) 0;
    border-top: 1px solid var(--color-surface-line);
  }

  .strip.below {
    border-top: 0;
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
    border-radius: var(--radius-md);
    opacity: var(--opacity-muted);
    cursor: pointer;
  }

  .thumb:hover,
  .thumb[aria-current='true'] {
    opacity: 1;
  }

  .thumb[aria-current='true'] {
    border-color: var(--color-brand-secondary);
    box-shadow: var(--ring) var(--color-brand-secondary);
  }

  .thumb img {
    position: absolute;
    inset: 3px;
    width: calc(100% - 6px);
    height: calc(100% - 6px);
    object-fit: contain;
  }
</style>
