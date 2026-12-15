// What was loaded of the pictures Claude read or wrote (spec 0003, BW1 to BW10).

import type { ToolPicture } from './bridge';

/**
 * What was loaded of the pictures of one conversation. It outlives the elements that draw
 * them: a strip moves on to the next line with every picture that is read.
 */
export class ToolPicturesState {
  #load: (id: string) => Promise<ToolPicture | null>;
  #asked: Record<string, true> = {};
  #loaded = $state.raw<Record<string, ToolPicture>>({});

  constructor(load: (id: string) => Promise<ToolPicture | null>) {
    this.#load = load;
  }

  /** The picture of the tool call, or `undefined` while it is on its way. */
  of(id: string): ToolPicture | undefined {
    return this.#loaded[id];
  }

  /** Loads the picture of the tool call, once. */
  async load(id: string): Promise<void> {
    if (this.#asked[id]) return;

    this.#asked[id] = true;
    const picture = await this.#load(id).catch(() => null);
    this.#loaded = { ...this.#loaded, [id]: picture ?? { kind: 'notShown' } };
  }
}
