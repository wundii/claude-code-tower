<script lang="ts">
  // Sets a value between 0 and 1. Who uses it says how wide it is.
  let {
    value,
    label,
    onchange,
    class: place,
  }: {
    value: number;
    label: string;
    onchange: (value: number) => void;
    class?: string;
  } = $props();
</script>

<input
  type="range"
  class={['slider', place]}
  min="0"
  max="1"
  step="0.05"
  aria-label={label}
  title={label}
  {value}
  style:--part="{value * 100}%"
  oninput={(event) => onchange(event.currentTarget.valueAsNumber)}
/>

<style>
  .slider {
    min-width: 0;
    height: 20px;
    margin: 0;
    appearance: none;
    background: none;
    cursor: pointer;
  }

  .slider::-webkit-slider-runnable-track {
    height: 4px;
    background: linear-gradient(
      90deg,
      var(--color-text-muted) var(--part),
      var(--color-surface-line-strong) var(--part)
    );
    border-radius: var(--radius-xs);
  }

  .slider::-webkit-slider-thumb {
    width: 12px;
    height: 12px;
    margin-top: -4px;
    appearance: none;
    background: var(--color-text-strong);
    border-radius: var(--radius-full);
  }
</style>
