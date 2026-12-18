// What can be done with a drawn diagram besides looking at it: copy its SVG, save it as a
// file. The diagram in the answer and the one shown large share it.

import type { SaveDiagram } from './diagramSave';

/** How long "copied" stays on the button. */
const SAID_FOR = 1500;

export class DiagramActions {
  copied = $state(false);
  /** The last save failed. */
  failed = $state(false);
  readonly #svg: () => string;
  readonly #save: SaveDiagram | null;

  constructor(svg: () => string, save: SaveDiagram | null) {
    this.#svg = svg;
    this.#save = save;
  }

  /** Whether it can be saved here. */
  get canSave(): boolean {
    return this.#save !== null;
  }

  /** Puts the SVG into the clipboard, as text. */
  async copy(): Promise<void> {
    await navigator.clipboard.writeText(this.#svg());
    this.copied = true;
    setTimeout(() => (this.copied = false), SAID_FOR);
  }

  /** Asks where to save the SVG and writes it there. */
  async save(): Promise<void> {
    if (!this.#save) return;
    this.failed = (await this.#save(this.#svg())) === null;
  }
}
