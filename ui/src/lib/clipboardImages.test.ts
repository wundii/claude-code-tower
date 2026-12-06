import { afterEach, describe, expect, it, vi } from 'vitest';
import { imageTypeOf, readClipboardImages } from './clipboardImages';

/** One entry of the clipboard, offered in these kinds. */
function entry(types: string[]): ClipboardItem {
  return {
    types,
    getType: (type: string) => Promise.resolve(new Blob([new Uint8Array(4)], { type })),
  } as unknown as ClipboardItem;
}

function clipboardWith(read: () => Promise<ClipboardItem[]>) {
  vi.stubGlobal('navigator', { clipboard: { read } });
}

afterEach(() => vi.unstubAllGlobals());

describe('imageTypeOf', () => {
  it('takes the PNG if an entry is offered in several kinds', () => {
    expect(imageTypeOf(['image/bmp', 'image/png'])).toBe('image/png');
  });

  it('takes the first image if there is no PNG', () => {
    expect(imageTypeOf(['text/html', 'image/jpeg'])).toBe('image/jpeg');
  });

  it('finds no image in an entry that is only text', () => {
    expect(imageTypeOf(['text/plain'])).toBeNull();
  });
});

describe('readClipboardImages', () => {
  it('hands out the images of the clipboard and leaves the text aside', async () => {
    clipboardWith(() => Promise.resolve([entry(['text/plain']), entry(['image/png'])]));

    const images = await readClipboardImages();

    expect(images.map((image) => image.type)).toEqual(['image/png']);
  });

  it('has no images if the clipboard cannot be read', async () => {
    clipboardWith(() => Promise.reject(new Error('not allowed')));

    const images = await readClipboardImages();

    expect(images).toEqual([]);
  });
});
