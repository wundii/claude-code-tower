import { describe, expect, it } from 'vitest';
import { readSounds } from './soundBlock';

describe('an audio block', () => {
  it('names one sound or several', () => {
    const bell = { title: 'Glocke', file: '/work/bell.wav' };

    expect(readSounds(JSON.stringify(bell))).toEqual([bell]);
    expect(readSounds(JSON.stringify([bell, bell]))).toEqual([bell, bell]);
  });

  it('calls a sound without a title after its file', () => {
    expect(readSounds('{"file": "/work/bell.wav"}')).toEqual([
      { title: 'bell.wav', file: '/work/bell.wav' },
    ]);
  });

  it('is not read if it is written differently', () => {
    for (const code of ['', '[]', '/work/bell.wav', '{"title": "Glocke"}', '[{"file": "a"}, 1]']) {
      expect(readSounds(code), code).toBeNull();
    }
  });
});
