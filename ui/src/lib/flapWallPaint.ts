// Draws the wall of flaps (flapWall.ts) on a canvas. Hundreds of flaps as elements would be
// too much for the first moment of Tower. Only flaps that turn are drawn again.

import { BLANK, BOARD_ROWS, currentTurn, type Face, type Flap, type FlapWall } from './flapWall';

/** The colours the wall takes from the theme. */
export interface WallColors {
  ground: string;
  /** The upper half of a flap from top to hinge, and the lower one from hinge to bottom. */
  upper: [string, string];
  lower: [string, string];
  shine: string;
  label: string;
  /** The gradient of the wordmark. */
  mark: [string, string, string];
  tones: Record<'number' | 'name' | 'loading' | 'ready' | 'call', string>;
}

export interface WallLabels {
  mark: string;
  number: string;
  name: string;
  state: string;
}

/** A flap is this many times as high as it is wide. */
const FLAP_RATIO = 1.42;
/** The board and the dark wall around it: this many flaps fit at least into the window. */
const COLUMNS_AT_LEAST = 50;
const ROWS_AT_LEAST = 22;
/** Never wider than this, so a large screen shows more wall and no giant letters. */
const FLAP_WIDTH_AT_MOST = 40;

/** How the window is cut into flaps, in CSS pixels. The board needs even numbers to be centred. */
export function wallGrid(
  width: number,
  height: number,
): { columns: number; rows: number; flapWidth: number; flapHeight: number } {
  const flapWidth = Math.max(
    1,
    Math.min(FLAP_WIDTH_AT_MOST, width / COLUMNS_AT_LEAST, height / ROWS_AT_LEAST / FLAP_RATIO),
  );
  const flapHeight = flapWidth * FLAP_RATIO;
  const even = (count: number) => 2 * Math.ceil(count / 2 - 0.001);
  return {
    columns: even(width / flapWidth),
    rows: even(height / flapHeight),
    flapWidth,
    flapHeight,
  };
}

function gradient(
  context: CanvasRenderingContext2D,
  [x1, y1, x2, y2]: [number, number, number, number],
  stops: [number, string][],
): CanvasGradient {
  const result = context.createLinearGradient(x1, y1, x2, y2);
  for (const [at, color] of stops) result.addColorStop(at, color);
  return result;
}

export class WallPainter {
  readonly #context: CanvasRenderingContext2D;
  readonly #faces = new Map<string, HTMLCanvasElement>();
  readonly #art: HTMLCanvasElement;
  /** What each flap showed when it was last drawn. */
  readonly #drawn = new Map<Flap, string>();
  readonly #offsetX: number;
  readonly #offsetY: number;

  /** `flapWidth` and `flapHeight` in pixels of the canvas. */
  constructor(
    readonly canvas: HTMLCanvasElement,
    context: CanvasRenderingContext2D,
    readonly wall: FlapWall,
    readonly flapWidth: number,
    readonly flapHeight: number,
    readonly colors: WallColors,
    readonly fonts: { text: string; code: string },
    labels: WallLabels,
  ) {
    this.#context = context;
    this.#offsetX = (canvas.width - wall.columns * flapWidth) / 2;
    this.#offsetY = (canvas.height - wall.rows * flapHeight) / 2;
    this.#art = this.#paintArt(labels);
  }

  draw(time: number): void {
    for (const flap of this.wall.flaps) this.#drawFlap(flap, time);
  }

  #x(column: number): number {
    return Math.round(this.#offsetX + column * this.flapWidth);
  }

  #y(row: number): number {
    return Math.round(this.#offsetY + row * this.flapHeight);
  }

  #drawFlap(flap: Flap, time: number): void {
    const index = currentTurn(flap, time);
    const turn = flap.turns[index];
    const progress = turn ? Math.min(1, (time - turn.time) / turn.length) : 1;
    const state = `${turn?.time}:${progress}`;
    if (this.#drawn.get(flap) === state) return;
    this.#drawn.set(flap, state);

    const now = turn?.to ?? BLANK;
    if (progress >= 1) {
      this.#half(flap, now, 'upper', 1, 0);
      this.#half(flap, now, 'lower', 1, 0);
      return;
    }
    // It falls: slowly at first, then faster. Halfway it stands out of the board.
    const angle = progress * progress * (1.6 - 0.6 * progress) * Math.PI;
    const before = flap.turns[index - 1]?.to ?? BLANK;
    this.#half(flap, now, 'upper', 1, 0.5 * Math.max(0, Math.cos(angle)));
    this.#half(flap, before, 'lower', 1, 0.5 * Math.sin(angle / 2));
    if (angle < Math.PI / 2) {
      this.#half(flap, before, 'upper', Math.cos(angle), 0.45 * Math.sin(angle));
    } else {
      this.#half(flap, now, 'lower', -Math.cos(angle), 0.35 * Math.sin(angle));
    }
  }

  /** One half of a face, squeezed to `open` of its height: it hangs on the hinge. */
  #half(flap: Flap, face: Face, side: 'upper' | 'lower', open: number, shade: number): void {
    if (open <= 0.01) return;
    const context = this.#context;
    const x = this.#x(flap.column);
    const y = this.#y(flap.row);
    const width = this.#x(flap.column + 1) - x;
    const middle = (this.#y(flap.row + 1) - y) / 2;
    // What stands out of the board comes closer and looks wider.
    const closer = (1 - open) * width * 0.07;
    const height = middle * open;
    const to = [
      x - closer,
      side === 'upper' ? y + middle - height : y + middle,
      width + 2 * closer,
      height,
    ] as const;

    if (face.kind === 'art') {
      const from = side === 'upper' ? y : y + middle;
      context.drawImage(this.#art, x, from, width, middle, ...to);
    } else {
      const image = this.#face(face);
      const half = image.height / 2;
      context.drawImage(image, 0, side === 'upper' ? 0 : half, image.width, half, ...to);
    }

    // What is written shines out of the dark.
    const dark = this.#darkness(flap) * (face.kind === 'blank' ? 1 : 0.3);
    context.globalAlpha = 1 - (1 - dark) * (1 - shade);
    context.fillStyle = this.colors.ground;
    context.fillRect(...to);
    context.globalAlpha = 1;
  }

  /** Light falls on the board; the wall around it lies in the dark. */
  #darkness(flap: Flap): number {
    const { columns, rows, width } = this.wall;
    const beside = Math.max(0, Math.abs(flap.column + 0.5 - columns / 2) - width / 2 - 0.5) / 11;
    const above = Math.max(0, Math.abs(flap.row + 0.5 - rows / 2) - BOARD_ROWS / 2) / 6;
    const away = Math.hypot(beside, above);
    return away === 0 ? 0.1 : Math.min(0.85, 0.2 + away * 0.55);
  }

  #face(face: Exclude<Face, { kind: 'art' }>): HTMLCanvasElement {
    const key = JSON.stringify(face);
    const known = this.#faces.get(key);
    if (known) return known;

    const image = document.createElement('canvas');
    const width = (image.width = Math.ceil(this.flapWidth));
    const height = (image.height = Math.ceil(this.flapHeight));
    this.#faces.set(key, image);
    const context = image.getContext('2d');
    if (!context) return image;

    this.#plate(context, width, height);
    if (face.kind === 'letter') {
      context.font = `600 ${height * 0.66}px ${this.fonts.code}`;
      context.textAlign = 'center';
      context.fillStyle = this.colors.tones[face.tone];
      context.fillText(face.letter, width / 2, height * 0.735);
      this.#shadeLower(context, 0, 0, width, height);
    }
    this.#hinge(context, 0, 0, width, height, true);
    if (face.kind === 'lamp') {
      const color = this.colors.tones[face.tone];
      const glow = context.createRadialGradient(
        width / 2,
        height / 2,
        0,
        width / 2,
        height / 2,
        width / 2,
      );
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'transparent');
      context.globalAlpha = face.low ? 0.1 : 0.5;
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
      context.globalAlpha = face.low ? 0.4 : 1;
      context.fillStyle = color;
      context.beginPath();
      context.arc(width / 2, height / 2, width * 0.17, 0, 2 * Math.PI);
      context.fill();
    }
    return image;
  }

  /** The two halves of an empty flap. */
  #plate(context: CanvasRenderingContext2D, width: number, height: number): void {
    const { ground, upper, lower, shine } = this.colors;
    const gap = Math.max(1, width * 0.04);
    const corner = width * 0.14;
    const middle = height / 2;
    const inner = width - 2 * gap;
    context.fillStyle = ground;
    context.fillRect(0, 0, width, height);

    context.fillStyle = gradient(
      context,
      [0, 0, 0, middle],
      [
        [0, upper[0]],
        [1, upper[1]],
      ],
    );
    context.beginPath();
    context.roundRect(gap, gap, inner, middle - gap, [corner, corner, 0, 0]);
    context.fill();
    context.fillStyle = gradient(
      context,
      [0, middle, 0, height],
      [
        [0, lower[0]],
        [1, lower[1]],
      ],
    );
    context.beginPath();
    context.roundRect(gap, middle, inner, middle - gap, [0, 0, corner, corner]);
    context.fill();

    context.globalAlpha = 0.07;
    context.fillStyle = shine;
    context.fillRect(gap + corner, gap, inner - 2 * corner, Math.max(1, height * 0.012));
    context.globalAlpha = 1;
  }

  /** The split in the middle, and the two pins the flap hangs on. */
  #hinge(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    pins: boolean,
  ): void {
    const split = Math.max(1, height * 0.022);
    context.fillStyle = this.colors.ground;
    context.fillRect(x, y + (height - split) / 2, width, split);
    if (!pins) return;
    const pin = width * 0.075;
    context.fillRect(x, y + height * 0.43, pin, height * 0.14);
    context.fillRect(x + width - pin, y + height * 0.43, pin, height * 0.14);
  }

  #shadeLower(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    context.globalAlpha = 0.12;
    context.fillStyle = this.colors.ground;
    context.fillRect(x, y + height / 2, width, height / 2);
    context.globalAlpha = 1;
  }

  /** The name and the labels, which lie across many flaps: each flap shows its piece of it. */
  #paintArt(words: WallLabels): HTMLCanvasElement {
    const image = document.createElement('canvas');
    image.width = this.canvas.width;
    image.height = this.canvas.height;
    const context = image.getContext('2d');
    if (!context) return image;

    const { mark, labels, left, width: columns } = this.wall;
    const places: [number, number, number, number][] = [];
    const place = (column: number, row: number) => {
      const x = this.#x(column);
      const y = this.#y(row);
      places.push([x, y, this.#x(column + 1) - x, this.#y(row + 1) - y]);
    };
    for (let row = 0; row < mark.rows; row += 1) {
      for (let column = 0; column < mark.columns; column += 1) {
        place(mark.column + column, mark.row + row);
      }
    }
    for (let column = 0; column < columns; column += 1) place(left + column, labels.row);
    const blank = this.#face({ kind: 'blank' });
    for (const [x, y, width, height] of places) context.drawImage(blank, x, y, width, height);

    this.#paintMark(context, words.mark);

    context.font = `600 ${this.flapHeight * 0.4}px ${this.fonts.text}`;
    context.fillStyle = this.colors.label;
    const base = this.#y(labels.row) + this.flapHeight * 0.84;
    for (const [word, column] of [
      [words.number, labels.number],
      [words.name, labels.name],
      [words.state, labels.state],
    ] as const) {
      context.fillText(word, this.#x(column) + this.flapWidth * 0.2, base);
    }

    for (const flap of places) {
      this.#hinge(context, ...flap, false);
      this.#shadeLower(context, ...flap);
    }
    return image;
  }

  /** The wordmark, as large as its flaps allow. */
  #paintMark(context: CanvasRenderingContext2D, word: string): void {
    const { mark } = this.wall;
    const x = this.#x(mark.column);
    const y = this.#y(mark.row);
    const width = mark.columns * this.flapWidth;
    const height = mark.rows * this.flapHeight;
    const measured = 100;
    const font = (size: number) => `italic 800 ${size}px ${this.fonts.text}`;

    context.font = font(measured);
    const box = context.measureText(word);
    const wide = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
    const high = box.actualBoundingBoxAscent;
    if (wide <= 0 || high <= 0) return;
    const scale = Math.min((width * 0.97) / wide, (height * 0.86) / high);

    const [from, middle, to] = this.colors.mark;
    context.save();
    context.font = font(measured * scale);
    context.fillStyle = gradient(
      context,
      [x, 0, x + wide * scale, 0],
      [
        [0, from],
        [0.6, middle],
        [1, to],
      ],
    );
    context.shadowColor = from;
    context.shadowBlur = this.flapHeight * 0.4;
    context.fillText(
      word,
      x + this.flapWidth * 0.15 + box.actualBoundingBoxLeft * scale,
      y + (height + high * scale) / 2,
    );
    context.restore();
  }
}
