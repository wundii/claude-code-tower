// What can be done with a drawn diagram besides looking at it: copy it as a picture, copy
// its code, save it as SVG or PNG, lay a drawing on light ground. The diagram in the answer
// and the one shown large share it.

import { diagramPng } from './diagramImage';
import type { SaveDiagram } from './diagramSave';
import type { Diagram } from './mermaid';

/** How long "copied" stays on the button. */
const SAID_FOR = 1500;

/** What stands under the diagram when something did not work. */
export type DiagramFailure = 'copy' | 'save' | 'save_picture';

/** A Mermaid diagram, or a drawing from an `svg` block. */
export type DiagramSort = 'diagram' | 'drawing';

/** Makes the picture of a diagram on a ground, a CSS variable of the theme. */
type MakePicture = (diagram: Diagram, ground: string) => Promise<Blob>;

export class DiagramActions {
  copied = $state(false);
  sourceCopied = $state(false);
  /** A drawing lies on light ground, for one that was made for white paper. */
  onPaper = $state(false);
  /** What failed last, until something works again. */
  failed = $state<DiagramFailure | null>(null);
  readonly isDrawing: boolean;
  readonly #diagram: () => Diagram | null;
  readonly #code: () => string;
  readonly #save: SaveDiagram | null;
  /** What a file is called before its ending. */
  readonly #fileName: () => string;
  readonly #picture: MakePicture;

  constructor(
    sort: DiagramSort,
    diagram: () => Diagram | null,
    code: () => string,
    save: SaveDiagram | null,
    fileName: () => string,
    /** Makes the picture; the tests give another. */
    picture: MakePicture = diagramPng,
  ) {
    this.isDrawing = sort === 'drawing';
    this.#diagram = diagram;
    this.#code = code;
    this.#save = save;
    this.#fileName = fileName;
    this.#picture = picture;
  }

  /** Whether it can be saved here. */
  get canSave(): boolean {
    return this.#save !== null;
  }

  /** What the diagram lies on, as a CSS variable of the theme. */
  get ground(): string {
    if (!this.isDrawing) return '--color-surface-panel';
    return this.onPaper ? '--color-surface-paper' : '--color-surface-ink';
  }

  /** Puts the diagram into the clipboard, as a PNG. */
  async copy(): Promise<void> {
    const diagram = this.#diagram();
    if (!diagram) return;

    try {
      // The clipboard takes the picture while it is still being made: WebKit only lets a
      // click write to it, and by the time the picture is done the click is over.
      const picture = this.#picture(diagram, this.ground);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
    } catch {
      this.failed = 'copy';
      return;
    }
    this.#worked('copy');
    this.copied = true;
    setTimeout(() => (this.copied = false), SAID_FOR);
  }

  /** Puts the code of the diagram into the clipboard. */
  async copySource(): Promise<void> {
    await navigator.clipboard.writeText(this.#code());
    this.sourceCopied = true;
    setTimeout(() => (this.sourceCopied = false), SAID_FOR);
  }

  /** Asks where to save the SVG and writes it there. */
  async save(): Promise<void> {
    const diagram = this.#diagram();
    if (!this.#save || !diagram) return;

    const saved = await this.#save.svg(diagram.svg, `${this.#fileName()}.svg`);
    if (saved === null) this.failed = 'save';
    else this.#worked('save');
  }

  /** Asks where to save the picture that is also copied, and writes it there. */
  async savePicture(): Promise<void> {
    const diagram = this.#diagram();
    if (!this.#save || !diagram) return;

    let saved: boolean | null = null;
    try {
      const picture = await this.#picture(diagram, this.ground);
      saved = await this.#save.picture(picture, `${this.#fileName()}.png`);
    } catch {
      // The picture could not be made; that reads like one that could not be written.
    }
    if (saved === null) this.failed = 'save_picture';
    else this.#worked('save_picture');
  }

  #worked(what: DiagramFailure): void {
    if (this.failed === what) this.failed = null;
  }
}
