import { describe, expect, it, vi } from 'vitest';
import type { ToolPicture } from './bridge';
import { ToolPicturesState } from './toolPicturesState.svelte';

describe('ToolPicturesState', () => {
  it('loads a picture once', async () => {
    const image: ToolPicture = { kind: 'image', data: 'data:,', format: 'PNG' };
    const load = vi.fn(async () => image);
    const pictures = new ToolPicturesState(load);

    await Promise.all([pictures.load('a'), pictures.load('a')]);

    expect(load).toHaveBeenCalledOnce();
    expect(pictures.of('a')).toEqual(image);
  });

  it('says so if a picture cannot be loaded', async () => {
    const pictures = new ToolPicturesState(() => Promise.reject(new Error('gone')));

    await pictures.load('a');

    expect(pictures.of('a')).toEqual({ kind: 'notShown' });
  });
});
