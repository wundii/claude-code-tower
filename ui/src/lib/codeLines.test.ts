import { describe, expect, it } from 'vitest';
import { fold, highlightedLines, plainLines } from './codeLines';

describe('fold', () => {
  it('leaves code alone that is short enough', () => {
    expect(fold('a\nb\n', 2)).toEqual({ code: 'a\nb\n', hiddenLines: 0, shortened: false });
  });

  it('keeps the first lines', () => {
    expect(fold('a\nb\nc\nd', 2)).toEqual({ code: 'a\nb', hiddenLines: 2, shortened: true });
  });

  it('cuts a line that is very long', () => {
    expect(fold('abcdef', 30, 4)).toEqual({ code: 'abcd', hiddenLines: 0, shortened: true });
  });

  it('counts the lines behind the cut', () => {
    expect(fold('ab\ncdef\ng', 30, 5)).toEqual({ code: 'ab\ncd', hiddenLines: 1, shortened: true });
  });

  it('cuts no character in half', () => {
    expect(fold('abc😀d', 30, 4).code).toBe('abc');
  });
});

describe('highlightedLines', () => {
  it('keeps each line with its break', () => {
    expect(highlightedLines('<span class="a">x</span> y\nz')).toEqual([
      '<span class="a">x</span> y\n',
      'z',
    ]);
  });

  it('closes and opens again a part that goes on over lines', () => {
    expect(highlightedLines('<span class="a">x\ny</span>')).toEqual([
      '<span class="a">x\n</span>',
      '<span class="a">y</span>',
    ]);
  });
});

describe('plainLines', () => {
  it('keeps empty lines and adds none at the end', () => {
    expect(plainLines('a\n\nb\n')).toEqual(['a\n', '\n', 'b\n']);
  });
});
