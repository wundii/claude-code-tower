// Images read straight from the clipboard. WebKitGTK hands a pasted screenshot to the `paste`
// event without its data (WebKit bugs 218519 and 325114), so the composer asks the clipboard
// itself when a paste brought neither an image nor a text.

/** Reads the images that lie in the clipboard right now. */
export type ReadClipboardImages = () => Promise<Blob[]>;

/** The kind a screenshot is taken in if the clipboard offers it in several. */
const PREFERRED_TYPE = 'image/png';

/** The kind of image to take from what one entry of the clipboard offers, if it has one. */
export function imageTypeOf(types: readonly string[]): string | null {
  if (types.includes(PREFERRED_TYPE)) return PREFERRED_TYPE;

  return types.find((type) => type.startsWith('image/')) ?? null;
}

/** Asks the browser for the images in the clipboard. Without access there are none. */
export const readClipboardImages: ReadClipboardImages = async () => {
  let items: ClipboardItem[];
  try {
    items = await navigator.clipboard.read();
  } catch {
    // An empty clipboard and a refused access look the same here: nothing to attach.
    return [];
  }

  const images: Blob[] = [];
  for (const item of items) {
    const type = imageTypeOf(item.types);
    if (type === null) continue;

    const image = await item.getType(type);
    // Some web views hand the data out without its kind.
    images.push(image.type === type ? image : new Blob([image], { type }));
  }

  return images;
};
