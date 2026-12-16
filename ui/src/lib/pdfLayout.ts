// Where the pages of a PDF lie below one another, and how large they are drawn.

import type { PageSize } from './pdfDocument';

/** As wide as the room, as a whole page, or CSS pixels per point. */
export type Zoom = 'width' | 'page' | number;

/** The room between two pages and around them. */
export const PAGE_GAP = 16;

const SMALLEST = 0.2;
const LARGEST = 6;
const STEP = 1.2;

/** CSS pixels per point for the zoom in a room of this size. */
export function scaleFor(zoom: Zoom, pages: PageSize[], room: PageSize): number {
  if (typeof zoom === 'number') return zoom;

  const widest = Math.max(...pages.map((page) => page.width), 1);
  const highest = Math.max(...pages.map((page) => page.height), 1);
  const byWidth = (room.width - 2 * PAGE_GAP) / widest;
  const byHeight = (room.height - 2 * PAGE_GAP) / highest;

  return clamped(zoom === 'width' ? byWidth : Math.min(byWidth, byHeight));
}

export function stepped(scale: number, larger: boolean): number {
  return clamped(larger ? scale * STEP : scale / STEP);
}

function clamped(scale: number): number {
  return Math.min(LARGEST, Math.max(SMALLEST, scale));
}

/** How far from the top each page begins. */
export function topsOf(pages: PageSize[], scale: number): number[] {
  let top = PAGE_GAP;

  return pages.map((page) => {
    const own = top;
    top += page.height * scale + PAGE_GAP;
    return own;
  });
}

/** The page that takes the upper part of the view, counted from 1. */
export function pageAt(tops: number[], scrolled: number, height: number): number {
  const line = scrolled + height / 3;
  const after = tops.findIndex((top) => top > line);

  return Math.max(1, after === -1 ? tops.length : after);
}

/** Formats of paper people know by name, upright, in millimetres. */
const PAPERS: [string, number, number][] = [
  ['A3', 297, 420],
  ['A4', 210, 297],
  ['A5', 148, 210],
  ['A6', 105, 148],
  ['Letter', 216, 279],
  ['Legal', 216, 356],
];

const MILLIMETRES_PER_POINT = 25.4 / 72;

/** The format of a page as people name it, or its measures. */
export function paperOf(page: PageSize): string {
  const [width, height] = [page.width, page.height].map((side) =>
    Math.round(side * MILLIMETRES_PER_POINT),
  ) as [number, number];
  const [short, long] = width < height ? [width, height] : [height, width];
  const known = PAPERS.find(([, w, h]) => Math.abs(w - short) <= 1 && Math.abs(h - long) <= 1);

  return known ? known[0] : `${width} × ${height} mm`;
}
