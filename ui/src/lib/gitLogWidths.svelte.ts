// How wide the outer columns of the Git log are (spec 0021, A1). A thing of the display: the
// UI keeps it itself.
import { KEEPS_NOTHING, type Kept } from './kept';

export const TREE_MIN = 160;
export const TREE_MAX = 500;
export const DETAIL_MIN = 280;
export const DETAIL_MAX = 1200;

export const FILES_MIN = 160;
export const FILES_MAX = 600;

export const PUSH_MIN = 240;
export const PUSH_MAX = 640;

class KeptWidth {
  #width = $state(0);

  constructor(
    private readonly kept: Kept,
    private readonly name: string,
    private readonly min: number,
    private readonly max: number,
    start: number,
  ) {
    const width = Number(kept.read(name));
    // What cannot be read, or lies outside the range, counts as the start width.
    this.#width = width >= min && width <= max ? width : start;
  }

  get width(): number {
    return this.#width;
  }

  resize(width: number): void {
    this.#width = Math.round(Math.max(this.min, Math.min(this.max, width)));
    this.kept.write(this.name, `${this.#width}`);
  }
}

export class GitLogWidths {
  readonly tree: KeptWidth;
  readonly detail: KeptWidth;
  /** The files beside a diff. */
  readonly files: KeptWidth;
  /** The commits of a push, beside what the picked one holds. */
  readonly push: KeptWidth;

  /** `kept` is where the widths survive a restart. */
  constructor(kept: Kept = KEEPS_NOTHING) {
    this.tree = new KeptWidth(kept, 'git-log-tree-width', TREE_MIN, TREE_MAX, 230);
    this.detail = new KeptWidth(kept, 'git-log-detail-width', DETAIL_MIN, DETAIL_MAX, 420);
    this.files = new KeptWidth(kept, 'git-log-files-width', FILES_MIN, FILES_MAX, 260);
    this.push = new KeptWidth(kept, 'git-push-commits-width', PUSH_MIN, PUSH_MAX, 340);
  }
}
