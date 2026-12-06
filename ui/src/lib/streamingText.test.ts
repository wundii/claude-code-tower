import { describe, expect, it } from 'vitest';
import { words } from './streamingText';

describe('words', () => {
  it('keeps the white space after each word', () => {
    expect(words('Ich sehe  mir\ndas an')).toEqual(['Ich ', 'sehe  ', 'mir\n', 'das ', 'an']);
  });

  it('gives the text back when its words are joined', () => {
    const text = '  Zwei Zeilen:\n\n- eins\n- zwei ';

    expect(words(text).join('')).toBe(text);
  });

  it('has no words for an empty text', () => {
    expect(words('')).toEqual([]);
  });
});
