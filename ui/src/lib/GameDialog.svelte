<script lang="ts">
  // The game for the time Claude works (spec 0050), in the frame of all dialogs. It is loaded
  // when it is opened, and nothing of it goes on once it is closed.
  import DialogFrame from './DialogFrame.svelte';
  import type { ClaudeInGame, GameHost, RunningGame } from './fundboot/fundboot';
  import type { GameState } from './game.svelte';
  import type { Translate } from './i18n';

  type Start = (canvas: HTMLCanvasElement, host: GameHost) => Promise<RunningGame>;

  let {
    game,
    claude,
    t,
    load = async () => (await import('./fundboot/fundboot.js')).startFundboot,
  }: {
    game: GameState;
    /** How things stand with Claude right now, asked for again and again. */
    claude: () => ClaudeInGame;
    t: Translate;
    /** Brings the game. Another one in tests, which have no canvas. */
    load?: () => Promise<Start>;
  } = $props();

  /** The moon goes on without anything happening in Tower. */
  const LOOK_AGAIN = 30_000;

  let canvas = $state<HTMLCanvasElement>();
  let running = $state.raw<RunningGame | null>(null);
  let failed = $state(false);
  let said = $state('');

  /** Two pictures later: what the window shows now is painted by then. */
  const painted = () =>
    new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

  $effect(() => {
    const place = canvas;
    const keys = place?.closest<HTMLElement>('[role="dialog"]');
    if (!place || !keys) return;

    let closed = false;
    let started: RunningGame | null = null;
    const begin = async () => {
      const [start, saved] = await Promise.all([load(), game.load()]);
      await painted();
      if (closed) return;

      const now = claude();
      const ready = await start(place, {
        start: new URLSearchParams({
          app: now.app,
          clock: String(now.clock),
          used: String(now.used),
          p: String(now.prog),
        }).toString(),
        saved,
        quiet: now.app === 'done',
        keys,
        calledOff: () => closed,
        save: (state) => game.keep(state),
        tell: (text) => (said = text),
      });
      if (closed) {
        ready.stop();
        return;
      }
      started = ready;
      for (const problem of started.problems) console.warn(`Fundboot: ${problem}`);
      running = started;
      place.focus({ preventScroll: true });
    };
    begin().catch((error: unknown) => {
      console.error(error);
      failed = true;
    });

    return () => {
      closed = true;
      started?.stop();
    };
  });

  $effect(() => {
    const now = running;
    if (!now) return;

    now.set(claude());
    const again = setInterval(() => now.set(claude()), LOOK_AGAIN);
    return () => clearInterval(again);
  });
</script>

<DialogFrame
  name="game"
  step="xxl"
  startsWhole
  title={t('game.title')}
  {t}
  onClose={() => game.close()}
>
  <div class="stage">
    <canvas
      width="480"
      height="270"
      tabindex="-1"
      aria-label={t('game.title')}
      class:ready={running !== null}
      bind:this={canvas}
    ></canvas>
    {#if failed}
      <p role="alert">{t('game.not_loaded')}</p>
    {:else if running === null}
      <p role="status">{t('game.loading')}</p>
    {:else}
      <!-- What the game writes into its picture, for screen readers. -->
      <p class="said" role="status">{said}</p>
    {/if}
  </div>

  {#snippet hints()}
    <span><kbd>←</kbd> <kbd>→</kbd> {t('game.key_sail')}</span>
    <span><kbd>{t('game.key_space')}</kbd> {t('game.key_salvage')}</span>
    <span><kbd>H</kbd> {t('game.key_hut')}</span>
    <span><kbd>I</kbd> {t('game.key_hold')}</span>
  {/snippet}
</DialogFrame>

<style>
  .stage {
    position: relative;
    flex: 1;
    display: grid;
    place-items: center;
    min-height: 0;
    overflow: hidden;
    container-type: size;
    background: var(--color-surface-ink);
  }

  /* As large as the room allows, in the shape of the picture. */
  canvas {
    grid-area: 1 / 1;
    width: min(100cqw, 100cqh * 16 / 9);
    height: auto;
    aspect-ratio: 16 / 9;
    visibility: hidden;
    outline: none;
    image-rendering: pixelated;
    touch-action: none;
    user-select: none;
  }

  canvas.ready {
    visibility: visible;
  }

  p {
    grid-area: 1 / 1;
    margin: 0;
    color: var(--color-text-muted);
  }

  .said {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
