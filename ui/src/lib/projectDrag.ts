// Where a project that is dragged in the side bar would land (spec 0017, Z4). Display only:
// the core keeps the order and is told the new position.

/** How far the pointer has to move before a press on a project becomes a drag, in pixels. */
export const DRAG_THRESHOLD = 5;

/** The vertical extent of a row, as the window lays it out. */
export interface Extent {
  top: number;
  bottom: number;
}

/**
 * Before which of the rows the pointer at `y` would put a project: 0 is before the first,
 * `rows.length` after the last. A row's upper half means before it, its lower half after it.
 */
export function insertionIndex(y: number, rows: Extent[]): number {
  const index = rows.findIndex((row) => y < (row.top + row.bottom) / 2);

  return index === -1 ? rows.length : index;
}

/**
 * The position the project at `from` gets when it is put before the row `before`, counted
 * in the list without it.
 */
export function positionAfterMove(from: number, before: number): number {
  return before > from ? before - 1 : before;
}
