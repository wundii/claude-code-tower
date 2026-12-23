<script lang="ts">
  // What the window shows while Tower starts: a wall of flaps that fills it, and in its middle a
  // departure board. Each row is something Tower reads and flaps over to "ready" when it is
  // there. Then the head says the start is cleared, and three slanted sheets in Tower's
  // colours sweep through the window; behind the last one stands the finished window.
  // It is decoration and lies above everything.
  import { onMount } from 'svelte';
  import type { TextKey } from './bridge';
  import type { Translate } from './i18n';
  import ColourSheets from './ColourSheets.svelte';
  import { FlapWall, type WallWords } from './flapWall';
  import { type WallColors, wallGrid, WallPainter } from './flapWallPaint';
  import { START_PARTS, type StartPart, type StartState } from './start.svelte';

  let { t, start }: { t: Translate; start: StartState } = $props();

  const NAMES: Record<StartPart, TextKey> = {
    projects: 'start.projects',
    sessions: 'start.sessions',
    limits: 'start.limits',
    conflicts: 'start.conflicts',
    favorites: 'start.favorites',
  };

  let canvas: HTMLCanvasElement;
  let wall: FlapWall | undefined;
  let painter: WallPainter | undefined;
  /** When the wall began to write, and what happened since: a new size writes it again. */
  let began = $state<number>();
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- only remembered, never shown
  const readyAt = new Map<StartPart, number>();
  let clearedAt: number | undefined;

  const leaving = $derived(start.phase === 'leaving' || start.phase === 'gone');

  function each(value: (part: StartPart, row: number) => string): Record<StartPart, string> {
    return Object.fromEntries(START_PARTS.map((part, row) => [part, value(part, row)])) as Record<
      StartPart,
      string
    >;
  }

  function words(): WallWords {
    // The flights count on from the one of the empty conversation: "TWR 101", "TWR 102", …
    const airline = t('console.fresh.number').split(' ')[0] ?? '';
    return {
      numbers: each((_, row) => `${airline} ${101 + row}`),
      names: each((part) => t(NAMES[part])),
      loading: t('start.loading'),
      ready: t('start.ready'),
      boarding: t('console.fresh.boarding'),
      cleared: t('start.cleared'),
    };
  }

  function colors(style: CSSStyleDeclaration): WallColors {
    const color = (name: string) => style.getPropertyValue(`--color-${name}`).trim();
    return {
      ground: color('surface-ink'),
      upper: [color('surface-line-strong'), color('surface-line')],
      lower: [color('surface-raised'), color('surface-line')],
      shine: color('text-strong'),
      label: color('text-muted'),
      mark: [color('brand-primary'), color('brand-primary-end'), color('brand-highlight')],
      tones: {
        number: color('text-faint'),
        name: color('text-normal'),
        loading: color('signal-working'),
        ready: color('signal-done'),
        call: color('brand-highlight'),
      },
    };
  }

  /** Cuts the window into flaps and writes on them what the board knows so far. */
  function build() {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return;
    const { innerWidth, innerHeight } = window;
    const density = window.devicePixelRatio || 1;
    const grid = wallGrid(innerWidth, innerHeight);
    canvas.width = Math.round(innerWidth * density);
    canvas.height = Math.round(innerHeight * density);

    wall = new FlapWall(grid.columns, grid.rows, words());
    for (const [part, time] of readyAt) wall.ready(part, time);
    if (clearedAt !== undefined) wall.clear(clearedAt);

    const style = getComputedStyle(document.documentElement);
    painter = new WallPainter(
      canvas,
      context,
      wall,
      grid.flapWidth * density,
      grid.flapHeight * density,
      colors(style),
      {
        text: style.getPropertyValue('--font-text'),
        code: style.getPropertyValue('--font-code'),
      },
      {
        mark: t('app.name'),
        number: t('console.fresh.flight'),
        name: t('console.fresh.destination'),
        state: t('console.fresh.status'),
      },
    );
  }

  onMount(() => {
    let frame = 0;
    let gone = false;

    const draw = () => {
      const time = performance.now() - (began ?? 0);
      wall?.advance(time);
      painter?.draw(time);
      // Under the sheets nothing turns any more.
      if (!leaving) frame = requestAnimationFrame(draw);
    };
    const resized = () => {
      if (began === undefined) return;
      build();
      cancelAnimationFrame(frame);
      draw();
    };

    // The faces of the board are there first, so it does not show in another one.
    const faces = document.fonts?.load
      ? Promise.all([
          document.fonts.load('600 15px "Fira Code"'),
          document.fonts.load('600 15px "Fira Sans"'),
          document.fonts.load('italic 800 22px "Fira Sans"'),
        ])
      : Promise.resolve();
    void faces
      .catch(() => undefined)
      .then(() => {
        if (gone) return;
        began = performance.now();
        build();
        draw();
      });

    window.addEventListener('resize', resized);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resized);
    };
  });

  // What the start reports goes onto the wall as soon as the wall is there.
  $effect(() => {
    if (began === undefined) return;
    const time = performance.now() - began;
    for (const part of START_PARTS) {
      if (!start.isReady(part) || readyAt.has(part)) continue;
      readyAt.set(part, time);
      wall?.ready(part, time);
    }
    if (start.phase !== 'boarding' && clearedAt === undefined) {
      clearedAt = time;
      wall?.clear(time);
    }
  });
</script>

<div class="start" class:leaving aria-hidden="true">
  <canvas bind:this={canvas} class:shown={began !== undefined}></canvas>
  <ColourSheets sweeping={leaving} />
</div>

<style>
  .start {
    position: fixed;
    inset: 0;
    z-index: calc(var(--layer-toast) + 1);
    overflow: hidden;
    background: var(--color-surface-ink);
    user-select: none;
  }

  /* The wall goes the moment the first sheet covers the whole window: halfway. */
  .start.leaving {
    background: transparent;
    transition: background 0s linear calc(var(--motion-slow) / 2);
    pointer-events: none;
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
    opacity: 0;
    transition: opacity var(--motion-medium) var(--ease);
  }

  canvas.shown {
    opacity: 1;
  }

  .leaving canvas {
    opacity: 0;
    transition: opacity 0s linear calc(var(--motion-slow) / 2);
  }
</style>
