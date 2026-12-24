// Reads the code of an `svg` block. A drawing is foreign content (spec 0048): it is only read
// as XML here and shown as an image, never set into the page.

import type { TextKey } from './bridge';
import type { Diagram } from './mermaid';

const SVG = 'http://www.w3.org/2000/svg';
const XLINK = 'http://www.w3.org/1999/xlink';
/** How long the longer side is at least, if only the `viewBox` tells the size. */
const LEAST = 320;

/** A drawing whose code can be read. `svg` is what is saved, `picture` what is shown. */
export interface Drawing extends Diagram {
  picture: string;
  /** What the drawing calls itself. */
  title: string | null;
}

/** Why a drawing cannot be shown: one of Tower's reasons, or what the reader of XML says. */
export type DrawingProblem = { key: TextKey } | { text: string };

/** What stands in front of the outermost element, and the element's opening tag. */
const BEGINNING =
  /^((?:\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE(?:[^>[]|\[[\s\S]*?\])*>)*<svg)((?:"[^"]*"|'[^']*'|[^>"'])*>)/i;

/** The code with the namespaces it uses but does not name. */
function withNamespaces(code: string): string {
  const [, front, rest] = BEGINNING.exec(code) ?? [];
  if (front === undefined || rest === undefined || !/^[\s/>]/.test(rest)) return code;

  let added = '';
  if (!/\sxmlns\s*=/.test(rest)) added += ` xmlns="${SVG}"`;
  if (/\sxlink:[a-z]+\s*=/.test(code) && !/\sxmlns:xlink\s*=/.test(rest)) {
    added += ` xmlns:xlink="${XLINK}"`;
  }
  return front + added + code.slice(front.length);
}

/** A length in pixels, or `null` for one in another unit or none at all. */
function pixels(value: string | null): number | null {
  const found = /^\s*\+?(\d+(?:\.\d*)?|\.\d+)(?:px)?\s*$/i.exec(value ?? '');
  const length = found ? Number(found[1]) : 0;
  return length > 0 ? length : null;
}

/** Width and height of the `viewBox`. */
function boxOf(root: Element): { width: number; height: number } | null {
  const numbers = (root.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const [, , width = 0, height = 0] = numbers;
  const usable = numbers.length === 4 && numbers.every(Number.isFinite);
  return usable && width > 0 && height > 0 ? { width, height } : null;
}

function sizeOf(root: Element): { width: number; height: number } | null {
  const width = pixels(root.getAttribute('width'));
  const height = pixels(root.getAttribute('height'));
  const box = boxOf(root);

  if (width !== null && height !== null) return { width, height };
  if (!box) return null;
  if (width !== null) return { width, height: (width * box.height) / box.width };
  if (height !== null) return { width: (height * box.width) / box.height, height };

  // A plan in metres has a `viewBox` of a few units only.
  const scale = Math.max(1, LEAST / Math.max(box.width, box.height));
  return { width: box.width * scale, height: box.height * scale };
}

/** What the reader of XML complains about, without the words browsers put around it. */
function complaint(error: Element): string {
  const text = (error.textContent ?? '').trim();
  return (/error on line[\s\S]*?(?=\s*Below is a rendering|$)/.exec(text)?.[0] ?? text).trim();
}

/** The drawing the code describes, or why it cannot be shown. */
export function readDrawing(code: string): Drawing | DrawingProblem {
  const svg = withNamespaces(code.trim());
  const read = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const error = read.getElementsByTagName('parsererror')[0];
  if (error) return { text: complaint(error) };

  const root = read.documentElement;
  if (root?.localName !== 'svg' || root.namespaceURI !== SVG) return { key: 'drawing.not_svg' };
  const size = sizeOf(root);
  if (!size) return { key: 'drawing.no_size' };

  const title = Array.from(root.children).find((child) => child.localName === 'title');
  const named = (title?.textContent ?? '').replace(/\s+/g, ' ').trim();

  // With its size and a `viewBox`, every browser scales the image as a whole.
  if (!boxOf(root)) root.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
  root.setAttribute('width', String(size.width));
  root.setAttribute('height', String(size.height));

  return {
    svg,
    ...size,
    picture: new XMLSerializer().serializeToString(read),
    title: named === '' ? null : named,
  };
}
