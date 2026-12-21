import { describe, expect, it, vi } from 'vitest';
import { MessageImagesState, withoutImageMarks } from './messageImages.svelte';

describe('the images of a message', () => {
  it('take the marks at the end out of the text', () => {
    expect(withoutImageMarks('Schau mal\n[Image #1] [Image #2]')).toEqual({
      text: 'Schau mal',
      images: 2,
    });
    expect(withoutImageMarks('[Image #1]')).toEqual({ text: '', images: 1 });
  });

  it('leave a text without marks at its end as it is', () => {
    expect(withoutImageMarks('Was heißt [Image #1] hier?')).toEqual({
      text: 'Was heißt [Image #1] hier?',
      images: 0,
    });
  });

  it('load each image once and keep what came', async () => {
    const load = vi.fn(async (id: string) => (id === 'a' ? 'data:image/png;base64,AA' : null));
    const images = new MessageImagesState(load);

    expect(images.of('a')).toBeUndefined();
    await Promise.all([images.load('a'), images.load('a'), images.load('b')]);

    expect(load).toHaveBeenCalledTimes(2);
    expect(images.of('a')).toBe('data:image/png;base64,AA');
    expect(images.of('b')).toBeNull();
  });

  it('take an image that cannot be loaded as missing', async () => {
    const images = new MessageImagesState(async () => {
      throw new Error('gone');
    });

    expect(await images.load('a')).toBeNull();
    expect(images.of('a')).toBeNull();
  });
});
