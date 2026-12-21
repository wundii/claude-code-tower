import { describe, expect, it } from 'vitest';
import { rangeCovers } from './diagramImage';

const points = (text: string) => new Set(Array.from(text, (letter) => letter.codePointAt(0)!));

describe('rangeCovers', () => {
  it('covers everything without a range', () => {
    expect(rangeCovers('', points('a'))).toBe(true);
  });

  it('knows single points, spans and wildcards', () => {
    expect(rangeCovers('U+0000-00FF, U+0131', points('ü'))).toBe(true);
    expect(rangeCovers('U+0131', points('ı'))).toBe(true);
    expect(rangeCovers('U+4??', points('д'))).toBe(true);
  });

  it('leaves out a font none of the letters need', () => {
    expect(rangeCovers('U+0400-045F, U+0490-0491', points('Gültig?'))).toBe(false);
  });
});
