<script lang="ts">
  // The line between two parts that stand side by side, such as the side bar and the console.
  // Dragging it, or the arrow keys while it has the focus, change the width of the left part.
  // Two parts can also be stacked: then it is the height of the upper part.
  let {
    width,
    min,
    max,
    label,
    origin = () => 0,
    unit = () => 1,
    stacked = false,
    bare = false,
    onResize,
    onReset,
  }: {
    width: number;
    min: number;
    max: number;
    label: string;
    /** Where the left part starts, from the window's left edge on. The side bar starts at it. */
    origin?: () => number;
    /** How many pixels one of `width` is, for a width that is not counted in pixels. */
    unit?: () => number;
    /** One part above the other instead of side by side. */
    stacked?: boolean;
    /** Draws no line of its own until it is used: it lies over an edge that is there anyway. */
    bare?: boolean;
    onResize: (width: number) => void;
    /** The user wants the usual width back. */
    onReset?: () => void;
  } = $props();

  const KEY_STEP = 16;

  function clamp(value: number): number {
    return Math.max(min, Math.min(max, value));
  }

  function startDrag(event: PointerEvent) {
    event.preventDefault();

    // The pointer's distance from where the left part starts is its width.
    const start = origin();
    const before = document.activeElement;
    const move = (moved: PointerEvent) =>
      onResize(clamp(((stacked ? moved.clientY : moved.clientX) - start) / unit()));
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      // The mouse must not take the keyboard out of the field the user types in.
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  }

  function onKeydown(event: KeyboardEvent) {
    const [back, on] = stacked ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    if (event.key !== back && event.key !== on) return;

    const step = KEY_STEP / unit();
    onResize(clamp(width + (event.key === on ? step : -step)));
  }
</script>

<button
  class="grip"
  class:stacked
  class:bare
  type="button"
  title={label}
  aria-label={label}
  onpointerdown={startDrag}
  onkeydown={onKeydown}
  ondblclick={onReset}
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
      background var(--motion-fast) var(--ease),
      box-shadow var(--motion-fast) var(--ease);
  }

  .stacked {
    flex-direction: column;
    width: auto;
    height: 9px;
    cursor: row-resize;
  }

  .stacked span {
    width: 100%;
    height: 1px;
  }

  .bare,
  .bare span {
    background: none;
  }

  .grip:hover span,
  .grip:active span,
  .grip:focus-visible span {
    background: linear-gradient(var(--color-brand-primary), var(--color-brand-primary-end));
    box-shadow: var(--glow-lg) var(--color-brand-primary);
  }
</style>
