// What can be done with a drawn diagram besides looking at it: copy it as a picture, copy
// its code, save its SVG as a file. The diagram in the answer and the one shown large share it.

import { diagramPng } from './diagramImage';
import type { SaveDiagram } from './diagramSave';
import type { Diagram } from './mermaid';

/** How long "copied" stays on the button. */
const SAID_FOR = 1500;

/** What stands under the diagram when something did not work. */
export type DiagramFailure = 'copy' | 'save';

export class DiagramActions {
  copied = $state(false);
  sourceCopied = $state(false);
  /** What failed last, until something works again. */
  failed = $state<DiagramFailure | null>(null);
  readonly #diagram: () => Diagram | null;
  readonly #code: () => string;
  readonly #save: SaveDiagram | null;
  readonly #picture: (diagram: Diagram) => Promise<Blob>;

  constructor(
    diagram: () => Diagram | null,
    code: () => string,
    save: SaveDiagram | null,
    /** Makes the picture; the tests give another. */
    picture: (diagram: Diagram) => Promise<Blob> = diagramPng,
  ) {
    this.#diagram = diagram;
    this.#code = code;
    this.#save = save;
    this.#picture = picture;
  }

  /** Whether it can be saved here. */
  get canSave(): boolean {
    return this.#save !== null;
  }

  /** Puts the diagram into the clipboard, as a PNG. */
  async copy(): Promise<void> {
    const diagram = this.#diagram();
    if (!diagram) return;

    try {
      // The clipboard takes the picture while it is still being made: WebKit only lets a
      // click write to it, and by the time the picture is done the click is over.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': this.#picture(diagram) })]);
    } catch {
      this.failed = 'copy';
      return;
    }
    if (this.failed === 'copy') this.failed = null;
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

    if ((await this.#save(diagram.svg)) === null) this.failed = 'save';
    else if (this.failed === 'save') this.failed = null;
  }
}
