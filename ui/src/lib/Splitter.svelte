<script lang="ts">
  // The line between the side bar and the console. Dragging it, or the arrow keys while it
  // has the focus, change the width of the side bar.
  let {
    width,
    min,
    max,
    label,
    onResize,
  }: {
    width: number;
    min: number;
    max: number;
    label: string;
    onResize: (width: number) => void;
  } = $props();

  const KEY_STEP = 16;

  function clamp(value: number): number {
    return Math.max(min, Math.min(max, value));
  }

  function startDrag(event: PointerEvent) {
    event.preventDefault();

    // The side bar starts at the window's left edge, so the pointer's x is its width.
    const move = (moved: PointerEvent) => onResize(clamp(moved.clientX));
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft') onResize(clamp(width - KEY_STEP));
    if (event.key === 'ArrowRight') onResize(clamp(width + KEY_STEP));
  }
</script>

<button
  class="grip"
  type="button"
  title={label}
  aria-label={label}
  onpointerdown={startDrag}
  onkeydown={onKeydown}
>
  <span></span>
</button>

<style>
  .grip {
    flex: none;
    display: flex;
    justify-content: center;
    width: 9px;
    padding: 0;
    background: var(--color-surface-ink);
    border: 0;
    cursor: col-resize;
    touch-action: none;
  }

  span {
    width: 1px;
    height: 100%;
    background: var(--color-surface-line-strong);
    transition:
      background 150ms,
      box-shadow 150ms;
  }

  .grip:hover span,
  .grip:active span,
  .grip:focus-visible span {
    background: linear-gradient(var(--color-brand-primary), var(--color-brand-primary-end));
    box-shadow: 0 0 14px var(--color-brand-primary);
  }
</style>
