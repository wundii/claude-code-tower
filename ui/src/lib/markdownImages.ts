// How a picture of a Markdown text gets loaded. Whoever draws a document that may show its
// pictures (the file view) sets the loader; where none is set (the answers of Claude), a
// picture's description stands for it.

import { getContext, setContext } from 'svelte';

/** Gives a picture as a URL the UI can draw, or `null` if there is none to show. */
export type LoadImage = (source: string) => Promise<string | null>;

const KEY = Symbol('markdown-images');

/** Lets the Markdown drawn below this component show its pictures. */
export function provideImages(load: LoadImage): void {
  setContext(KEY, load);
}

/** The loader set above this component, or `undefined` if pictures are not shown here. */
export function imageLoader(): LoadImage | undefined {
  return getContext<LoadImage | undefined>(KEY);
}
