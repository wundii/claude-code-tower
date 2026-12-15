// The graph beside the history (spec 0021, G1 to G3) as lines and dots to draw: one picture
// per row, which together make the lines run on.

import type { GraphLine, GraphRow } from './bridge';

export const ROW_HEIGHT = 28;
export const LANE_WIDTH = 13;
/** More lanes than these are not drawn. */
export const MOST_LANES = 10;

const COLOURS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

export interface DrawnLine {
  path: string;
  colour: string;
}

export function laneColour(colour: number): string {
  return `var(--color-lanes-${COLOURS[colour % COLOURS.length]})`;
}

function centre(lane: number): number {
  return lane * LANE_WIDTH + LANE_WIDTH / 2;
}

/** How many lanes a row takes. */
export function lanesOf(row: GraphRow): number {
  const lanes = [...row.above, ...row.below].flatMap(({ from, to }) => [from, to]);

  return Math.max(row.lane, ...lanes) + 1;
}

/** How wide the graph beside these rows is. */
export function graphWidth(rows: (GraphRow | null)[]): number {
  let lanes = 0;
  for (const row of rows) if (row !== null) lanes = Math.max(lanes, lanesOf(row));

  return lanes === 0 ? 0 : Math.min(lanes, MOST_LANES) * LANE_WIDTH + (lanes > MOST_LANES ? 8 : 0);
}

const EDGE = MOST_LANES * LANE_WIDTH;

function half(lines: GraphLine[], top: number): DrawnLine[] {
  const bottom = top + ROW_HEIGHT / 2;

  return lines.flatMap(({ from, to, colour }) => {
    const out = [from >= MOST_LANES, to >= MOST_LANES];
    if (out[0] && out[1]) return [];

    if (out[0] || out[1]) {
      // It goes on beyond the edge: a short arrow says so.
      const inside = centre(out[0] ? to : from);
      const at = out[0] ? bottom : top;
      const turn = (top + bottom) / 2;
      const tip = EDGE + 4;
      const path =
        `M${inside} ${at} Q${inside} ${turn} ${inside + LANE_WIDTH / 2} ${turn} H${tip}` +
        ` M${tip - 3} ${turn - 3} L${tip} ${turn} L${tip - 3} ${turn + 3}`;
      return [{ path, colour: laneColour(colour) }];
    }

    const [start, end] = [centre(from), centre(to)];
    const path =
      start === end
        ? `M${start} ${top} V${bottom}`
        : `M${start} ${top} C${start} ${top + 9} ${end} ${bottom - 9} ${end} ${bottom}`;
    return [{ path, colour: laneColour(colour) }];
  });
}

/** The lines of a row, those of its upper half first. */
export function drawnLines(row: GraphRow): DrawnLine[] {
  return [...half(row.above, 0), ...half(row.below, ROW_HEIGHT / 2)];
}

/** Where the dot of a row lies. One beyond the last drawn lane lies at the edge. */
export function dotX(row: GraphRow): number {
  return Math.min(centre(row.lane), EDGE);
}
