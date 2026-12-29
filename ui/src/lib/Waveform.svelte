<script lang="ts">
  // How loud a sound is along its time, and the slider that goes to a place in it.
  let {
    peaks,
    duration,
    position,
    label,
    spoken,
    disabled = false,
    onseek,
  }: {
    /** How loud its parts are, from 0 to 1. Empty while nothing is known. */
    peaks: number[];
    /** In seconds, like `position`. */
    duration: number;
    position: number;
    label: string;
    /** The position in words, for a screen reader. */
    spoken: string;
    disabled?: boolean;
    onseek: (position: number) => void;
  } = $props();

  const HEIGHT = 56;
  const STEP = 4;
  const LEAST = 2;

  let width = $state(0);

  /** One upright line for each bar, as high as the loudest part it stands for. */
  const bars = $derived.by(() => {
    const count = Math.floor(width / STEP);
    const lines = Array.from({ length: count }, (_, bar) => {
      const from = Math.floor((bar * peaks.length) / count);
      const to = Math.max(from + 1, Math.floor(((bar + 1) * peaks.length) / count));
      const high = Math.max(LEAST, Math.max(0, ...peaks.slice(from, to)) * HEIGHT);
      return `M${bar * STEP + 1} ${((HEIGHT - high) / 2).toFixed(1)}v${high.toFixed(1)}`;
    });
    return lines.join('');
  });
  const played = $derived(duration > 0 ? (position / duration) * 100 : 0);
</script>

<div class="wave" bind:clientWidth={width}>
  <svg aria-hidden="true" {width} height={HEIGHT}><path d={bars} /></svg>
  <svg class="played" aria-hidden="true" {width} height={HEIGHT} style:--played="{played}%">
    <path d={bars} />
  </svg>
  <input
    type="range"
    min="0"
    max={duration}
    step="0.01"
    value={position}
    aria-label={label}
    aria-valuetext={spoken}
    {disabled}
    oninput={(event) => onseek(event.currentTarget.valueAsNumber)}
  />
</div>

<style>
  .wave {
    position: relative;
    flex: 1;
    min-width: 0;
    height: 56px;
    overflow: hidden;
    border-radius: var(--radius-sm);
  }

  .wave:has(:focus-visible) {
    outline: 2px solid var(--color-signal-working);
    outline-offset: 2px;
  }

  svg {
    position: absolute;
    inset: 0;
    color: var(--color-text-faint);
  }

  .played {
    color: var(--color-brand-primary);
    clip-path: inset(0 calc(100% - var(--played)) 0 0);
  }

  path {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
  }

  /* The slider itself is not seen: the waveform is its picture. */
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    cursor: pointer;
    opacity: 0;
  }

  input:disabled {
    cursor: default;
  }
</style>
