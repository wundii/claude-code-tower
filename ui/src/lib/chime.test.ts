import { afterEach, describe, expect, it, vi } from 'vitest';
import { playChime } from './chime';

describe('playChime', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('does nothing where the window has no audio engine', () => {
    vi.stubGlobal('AudioContext', undefined);

    expect(() => playChime('start')).not.toThrow();
  });
});
