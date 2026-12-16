// The pages of a PDF, drawn by pdf.js (spec 0026). The library is large, so it is loaded with
// the first PDF. Nothing here reaches for the net: all its parts ship with Tower.

import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

export interface PageSize {
  /** In points, 72 to an inch. */
  width: number;
  height: number;
}

/** A link on a page. Its place is in parts of the page's width and height. */
export interface PageLink {
  left: number;
  top: number;
  width: number;
  height: number;
  /** An address, or `null` if it leads to a page. */
  address: string | null;
  page: number | null;
}

/** Drawing that is under way. */
export interface Drawing {
  done: Promise<void>;
  cancel: () => void;
}

export interface PdfDocument {
  pageCount: number;
  /** Pages are counted from 1. */
  size: (page: number) => Promise<PageSize>;
  /** Draws the page this many CSS pixels wide. */
  draw: (page: number, canvas: HTMLCanvasElement, width: number) => Drawing;
  /** Lays the words of the page over it, so they can be marked and copied. */
  writeText: (page: number, layer: HTMLElement, width: number) => Drawing;
  links: (page: number) => Promise<PageLink[]>;
  close: () => void;
}

/** Why the pages cannot be shown. */
export type PdfProblem = 'damaged' | 'locked';

/** More than this many pixels WebKit does not draw on one canvas. */
const MOST_PIXELS = 16_000_000;

async function library() {
  const [pdfjs, worker, ...parts] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    import('pdfjs-dist/wasm/jbig2.wasm?url'),
    import('pdfjs-dist/wasm/openjpeg.wasm?url'),
    import('pdfjs-dist/wasm/qcms_bg.wasm?url'),
    import('pdfjs-dist/standard_fonts/FoxitSymbol.pfb?url'),
    import('pdfjs-dist/standard_fonts/FoxitDingbats.pfb?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const names = [
    'jbig2.wasm',
    'openjpeg.wasm',
    'qcms_bg.wasm',
    'FoxitSymbol.pfb',
    'FoxitDingbats.pfb',
  ];
  const places = new Map(names.map((name, index) => [name, parts[index]!.default]));

  /** Hands pdf.js the parts it asks for by name: decoders of pictures and two fonts. */
  class Parts {
    async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
      const place = places.get(filename);
      if (place === undefined) throw new Error(`Tower ships no ${filename}`);

      return new Uint8Array(await (await fetch(place)).arrayBuffer());
    }
  }

  return { pdfjs, Parts };
}

let loading: ReturnType<typeof library> | null = null;

function bytesOf(data: string): Uint8Array {
  return Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
}

/** Opens a PDF from its bytes as base64. Rejects with a `PdfProblem`. */
export async function openPdf(data: string): Promise<PdfDocument> {
  loading ??= library();
  const { pdfjs, Parts } = await loading;
  const task = pdfjs.getDocument({
    data: bytesOf(data),
    BinaryDataFactory: Parts,
    useWorkerFetch: false,
    // Only so that pdf.js asks for these parts at all; `Parts` knows where they are.
    wasmUrl: 'parts/',
    standardFontDataUrl: 'parts/',
    enableXfa: false,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  });

  let document: PDFDocumentProxy;
  try {
    document = await task.promise;
  } catch (error) {
    void task.destroy();
    const problem: PdfProblem =
      (error as Error | null)?.name === 'PasswordException' ? 'locked' : 'damaged';
    throw problem;
  }

  const scaled = (page: PDFPageProxy, width: number) =>
    page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });

  /** Runs what can be cancelled once the page is there. Being cancelled is no failure. */
  function drawing(
    number: number,
    start: (page: PDFPageProxy) => { done: Promise<unknown>; cancel: () => void },
  ): Drawing {
    let cancelled = false;
    let running: { cancel: () => void } | null = null;

    return {
      done: (async () => {
        const page = await document.getPage(number);
        if (cancelled) return;

        const started = start(page);
        running = started;
        await started.done.catch((error: unknown) => {
          if (!cancelled) throw error;
        });
      })(),
      cancel: () => {
        cancelled = true;
        running?.cancel();
      },
    };
  }

  return {
    pageCount: document.numPages,

    size: async (number) => {
      const { width, height } = (await document.getPage(number)).getViewport({ scale: 1 });

      return { width, height };
    },

    draw: (number, canvas, width) =>
      drawing(number, (page) => {
        const shown = scaled(page, width);
        const sharpness = Math.min(
          window.devicePixelRatio || 1,
          Math.sqrt(MOST_PIXELS / (shown.width * shown.height)),
        );
        const viewport = page.getViewport({ scale: shown.scale * sharpness });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const task = page.render({ canvas, viewport });

        return { done: task.promise, cancel: () => task.cancel() };
      }),

    writeText: (number, layer, width) =>
      drawing(number, (page) => {
        const viewport = scaled(page, width);
        layer.replaceChildren();
        layer.style.setProperty('--total-scale-factor', `${viewport.scale}`);
        const text = new pdfjs.TextLayer({
          textContentSource: page.streamTextContent(),
          container: layer,
          viewport,
        });

        return { done: text.render(), cancel: () => text.cancel() };
      }),

    links: async (number) => {
      const page = await document.getPage(number);
      const viewport = page.getViewport({ scale: 1 });
      const links: PageLink[] = [];

      for (const note of await page.getAnnotations()) {
        if (note.subtype !== 'Link') continue;

        const target = note.url ? null : await pageOf(note.dest);
        if (!note.url && target === null) continue;

        const corner = (x: number, y: number) =>
          viewport.convertToViewportPoint(x, y) as [number, number];
        const [x1, y1] = corner(note.rect[0], note.rect[1]);
        const [x2, y2] = corner(note.rect[2], note.rect[3]);
        links.push({
          left: Math.min(x1, x2) / viewport.width,
          top: Math.min(y1, y2) / viewport.height,
          width: Math.abs(x2 - x1) / viewport.width,
          height: Math.abs(y2 - y1) / viewport.height,
          address: note.url ?? null,
          page: target,
        });
      }
      return links;
    },

    close: () => void task.destroy(),
  };

  /** The page a link within the document leads to. */
  async function pageOf(target: unknown): Promise<number | null> {
    try {
      const place = typeof target === 'string' ? await document.getDestination(target) : target;
      if (!Array.isArray(place)) return null;
      if (typeof place[0] === 'number') return place[0] + 1;

      return (await document.getPageIndex(place[0])) + 1;
    } catch {
      return null;
    }
  }
}
