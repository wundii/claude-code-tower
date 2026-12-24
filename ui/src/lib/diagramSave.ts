// Saving a diagram goes through the bridge; who shows answers provides how.

import { getContext, setContext } from 'svelte';

/**
 * Asks where to save a diagram, proposing `name`, and writes it: `false` if cancelled, `null`
 * if it failed.
 */
export interface SaveDiagram {
  svg(svg: string, name: string): Promise<boolean | null>;
  picture(png: Blob, name: string): Promise<boolean | null>;
}

export const DIAGRAM_SAVE = Symbol('save diagram');

export function provideDiagramSave(save: SaveDiagram): void {
  setContext(DIAGRAM_SAVE, save);
}

/** How to save a diagram, or `null` where nobody provides it. */
export function diagramSave(): SaveDiagram | null {
  return getContext<SaveDiagram | undefined>(DIAGRAM_SAVE) ?? null;
}
