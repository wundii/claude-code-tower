// How large the window shows all it holds: the size the UI is drawn for and two larger steps
// (spec 0018). A thing of the display: the UI keeps it itself, the core does not know of it.
import { KEEPS_NOTHING, type Kept } from './kept';

/** The steps, from the drawn size upwards. */
export const TEXT_SIZES = ['default', 'large', 'larger'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

/** The scale of each step; 1 is the size the UI is drawn for. */
const SCALE: Record<TextSize, number> = { default: 1, large: 1.15, larger: 1.3 };

/** The name the step is kept under. */
const KEPT_NAME = 'text-size';

function readSize(kept: Kept): TextSize {
  const size = kept.read(KEPT_NAME);
  // What cannot be read counts as the drawn size.
  return TEXT_SIZES.find((known) => known === size) ?? 'default';
}

export class TextSizeState {
  #size = $state<TextSize>('default');
  readonly #apply: (scale: number) => void;
  readonly #kept: Kept;

  /**
   * `apply` scales the window; `kept` is where the step survives a restart. The kept step
   * is applied at once, so the window starts in it.
   */
  constructor(apply: (scale: number) => void, kept: Kept = KEEPS_NOTHING) {
    this.#apply = apply;
    this.#kept = kept;
    this.#size = readSize(kept);
    apply(SCALE[this.#size]);
  }

  get size(): TextSize {
    return this.#size;
  }

  choose(size: TextSize): void {
    this.#size = size;
    this.#kept.write(KEPT_NAME, size);
    this.#apply(SCALE[size]);
  }
}
