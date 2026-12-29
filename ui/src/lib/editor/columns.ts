// Blocks of text: a stretch of columns over several lines (spec 0045). Everything counts in
// columns as they are seen, so a tab counts as wide as it is drawn. Nothing here knows the
// screen: lines go in, lines come out.

import { countColumn, findColumn } from '@codemirror/state';

/** A block. `anchor` is the corner it was begun at, `head` the one that moves. */
export interface Block {
  anchorLine: number;
  anchorColumn: number;
  headLine: number;
  headColumn: number;
}

/** A block by its edges. Lines count from 0; `right` is the column after the last one. */
export interface Edges {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export function edgesOf(block: Block): Edges {
  return {
    top: Math.min(block.anchorLine, block.headLine),
    bottom: Math.max(block.anchorLine, block.headLine),
    left: Math.min(block.anchorColumn, block.headColumn),
    right: Math.max(block.anchorColumn, block.headColumn),
  };
}

/** The column at a place of a line. */
export function columnAt(line: string, offset: number, tabSize: number): number {
  return countColumn(line, tabSize, offset);
}

/** The place in a line at a column; the end of a line that is shorter. */
export function offsetAt(line: string, column: number, tabSize: number): number {
  return findColumn(line, column, tabSize);
}

/** The spaces that are missing for a line to reach a column. */
export function gapTo(line: string, column: number, tabSize: number): string {
  return ' '.repeat(Math.max(0, column - countColumn(line, tabSize)));
}

/** What the block holds, one text for each of its lines. A short line gives less or nothing. */
export function textOf(lines: readonly string[], edges: Edges, tabSize: number): string[] {
  return lines
    .slice(edges.top, edges.bottom + 1)
    .map((line) =>
      line.slice(offsetAt(line, edges.left, tabSize), offsetAt(line, edges.right, tabSize)),
    );
}

/** The lines with the texts put in at a column, one below the other. Lines that are too short
 *  are filled with spaces, lines that are missing are added. */
export function putIn(
  lines: readonly string[],
  texts: readonly string[],
  top: number,
  column: number,
  tabSize: number,
): string[] {
  const result = [...lines];
  while (result.length < top + texts.length) result.push('');

  const width = Math.max(0, ...texts.map((text) => countColumn(text, tabSize)));
  texts.forEach((text, index) => {
    const line = result[top + index] ?? '';
    const at = offsetAt(line, column, tabSize);
    const after = line.slice(at);
    // What stands behind the block moves over by its whole width, in every line alike. At the
    // end of a line nothing is filled up: no spaces nobody sees.
    const fill = after === '' ? '' : gapTo(text, width, tabSize);
    if (text === '' && after === '') return;

    result[top + index] = line.slice(0, at) + gapTo(line, column, tabSize) + text + fill + after;
  });

  return result;
}

/** The lines without what the block holds. */
export function takeOut(lines: readonly string[], edges: Edges, tabSize: number): string[] {
  return lines.map((line, index) =>
    index < edges.top || index > edges.bottom
      ? line
      : line.slice(0, offsetAt(line, edges.left, tabSize)) +
        line.slice(offsetAt(line, edges.right, tabSize)),
  );
}

/** The column of the next step of the indentation (`1`) or of the one before (`-1`). */
export function stepFrom(column: number, width: number, direction: -1 | 1): number {
  return direction === 1
    ? (Math.floor(column / width) + 1) * width
    : Math.max(0, (Math.ceil(column / width) - 1) * width);
}

/** How many columns before `column` are blank in every line that reaches so far, at most
 *  `most`. */
export function blankBefore(
  lines: readonly string[],
  column: number,
  most: number,
  tabSize: number,
): number {
  let blank = most;
  for (const line of lines) {
    if (countColumn(line, tabSize) < column) continue;

    const before = line.slice(0, offsetAt(line, column, tabSize));
    const text = before.trimEnd();
    blank = Math.min(blank, countColumn(before, tabSize) - countColumn(text, tabSize));
  }
  return blank;
}

/** What moving a block gives: the lines, and where the block stands now. */
export interface Moved {
  lines: string[];
  edges: Edges;
}

/** Moves the block so that its upper left corner stands at `line` and `column`, counted
 *  without the block. With `copy` it stays where it was, too. */
export function moveBlock(
  lines: readonly string[],
  edges: Edges,
  line: number,
  column: number,
  tabSize: number,
  copy = false,
): Moved {
  const texts = textOf(lines, edges, tabSize);
  const rest = copy ? lines : takeOut(lines, edges, tabSize);
  const width = edges.right - edges.left;
  const top = Math.max(0, line);
  const left = Math.max(0, column);

  return {
    lines: putIn(rest, texts, top, left, tabSize),
    edges: { top, bottom: top + texts.length - 1, left, right: left + width },
  };
}

/** The column to give `moveBlock` for a block that is dropped at a column of the text as it is
 *  seen: behind the block itself everything moves up by its width. */
export function dropColumn(edges: Edges, line: number, column: number): number {
  const width = edges.right - edges.left;
  const height = edges.bottom - edges.top;
  const sharesLines = line <= edges.bottom && line + height >= edges.top;
  if (!sharesLines || column <= edges.left) return column;

  return column >= edges.right ? column - width : edges.left;
}
