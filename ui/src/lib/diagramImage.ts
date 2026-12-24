// Turns a drawn diagram into a PNG, for the clipboard or a file: on its ground, twice as fine
// as on the screen, with Tower's fonts inside. An SVG that is drawn as an image sees
// no font of the page, so the fonts it names travel with it.

import type { Diagram } from './mermaid';

/** How many pixels of the picture one pixel of the diagram gets. */
const SCALE = 2;
/** The room around the diagram, in its own pixels. */
const MARGIN = 16;

/** The address under which an SVG is shown as an image. */
export function svgAddress(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** The value of a colour of Tower's theme. */
function colour(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Whether a `unicode-range` covers one of the code points. Without a range it covers all. */
export function rangeCovers(range: string, points: Set<number>): boolean {
  if (range.trim() === '') return true;

  return range.split(',').some((part) => {
    const found = /^u\+([0-9a-f?]+)(?:-([0-9a-f]+))?$/i.exec(part.trim());
    if (!found) return false;
    const from = parseInt(found[1]!.replaceAll('?', '0'), 16);
    const to = parseInt(found[2] ?? found[1]!.replaceAll('?', 'f'), 16);
    for (const point of points) if (point >= from && point <= to) return true;
    return false;
  });
}

const fontData = new Map<string, Promise<string>>();

/** The file behind the address, as a `data:` address. */
function asData(url: string): Promise<string> {
  let data = fontData.get(url);
  if (!data) {
    data = fetch(url)
      .then((response) => response.blob())
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error ?? new Error('font'));
            reader.readAsDataURL(blob);
          }),
      );
    fontData.set(url, data);
  }
  return data;
}

/** The `@font-face` rules of the page for the fonts the SVG names, with their files inside. */
async function fontsFor(svg: string, text: string): Promise<string> {
  const points = new Set(Array.from(text, (letter) => letter.codePointAt(0)!));
  const rules = Array.from(document.styleSheets).flatMap((sheet) => {
    try {
      return Array.from(sheet.cssRules).filter((rule) => rule instanceof CSSFontFaceRule);
    } catch {
      // A sheet from another site does not show its rules.
      return [];
    }
  });

  const faces = rules.map(async (rule) => {
    const style = rule.style;
    const family = style.getPropertyValue('font-family').replaceAll(/["']/g, '').trim();
    const source = /url\((["']?)(.+?)\1\)/.exec(style.getPropertyValue('src'))?.[2];
    if (!source || !svg.includes(family)) return '';
    if (!rangeCovers(style.getPropertyValue('unicode-range'), points)) return '';

    const url = new URL(source, rule.parentStyleSheet?.href ?? document.baseURI).href;
    const data = await asData(url).catch(() => null);
    if (data === null) return '';
    const range = style.getPropertyValue('unicode-range');

    return (
      `@font-face{font-family:"${family}";` +
      `font-style:${style.getPropertyValue('font-style') || 'normal'};` +
      `font-weight:${style.getPropertyValue('font-weight') || '400'};` +
      `src:url(${data});${range === '' ? '' : `unicode-range:${range};`}}`
    );
  });

  return (await Promise.all(faces)).join('');
}

/** The SVG as a file of its own: valid XML, with its size in pixels and its fonts inside. */
async function standalone(diagram: Diagram): Promise<string> {
  // A drawing is that already, and its picture is what the user sees.
  if (diagram.picture !== undefined) return diagram.picture;

  // Mermaid's SVG is written as HTML (`<br>` in a label), which is no XML yet.
  const parsed = new DOMParser().parseFromString(diagram.svg, 'text/html');
  const svg = parsed.querySelector('svg');
  if (!svg) throw new Error('no svg');

  svg.setAttribute('width', String(diagram.width));
  svg.setAttribute('height', String(diagram.height));
  svg.style.removeProperty('max-width');

  const fonts = await fontsFor(diagram.svg, svg.textContent ?? '');
  if (fonts !== '') {
    const style = parsed.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = fonts;
    svg.prepend(style);
  }

  return new XMLSerializer().serializeToString(svg);
}

function loaded(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The diagram could not be read as an image.'));
    image.src = source;
  });
}

/** The diagram as a PNG on a ground, a CSS variable of the theme. */
export async function diagramPng(diagram: Diagram, ground: string): Promise<Blob> {
  const svg = await standalone(diagram);
  const image = await loaded(svgAddress(svg));
  // The fonts inside are read after the image has loaded; one frame later they are there.
  await image.decode().catch(() => {});

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((diagram.width + 2 * MARGIN) * SCALE);
  canvas.height = Math.ceil((diagram.height + 2 * MARGIN) * SCALE);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');

  context.fillStyle = colour(ground);
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(
    image,
    MARGIN * SCALE,
    MARGIN * SCALE,
    diagram.width * SCALE,
    diagram.height * SCALE,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be written.'))),
      'image/png',
    );
  });
}
