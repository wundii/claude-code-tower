import { describe, expect, it } from 'vitest';
import {
  MOST_CHARACTERS,
  MOST_LINES,
  characterCount,
  expanded,
  isLarge,
  lineCount,
  normalized,
  pasted,
  present,
  without,
} from './pastedText';
import type { Describe } from './pastedText';

const describeIt: Describe = (number, lines, characters) =>
  `[Text #${number} ${lines}/${characters}]`;

function lines(count: number): string {
  return Array.from({ length: count }, (_, index) => `line ${index + 1}`).join('\n');
}

describe('pasted texts', () => {
  it('counts lines without one for a line end at the very end', () => {
    expect(lineCount('')).toBe(0);
    expect(lineCount('one')).toBe(1);
    expect(lineCount('one\ntwo')).toBe(2);
    expect(lineCount('one\ntwo\n')).toBe(2);
    expect(lineCount('one\n\nthree')).toBe(3);
  });

  it('counts characters as a reader sees them', () => {
    expect(characterCount('äöü')).toBe(3);
    expect(characterCount('a😀b')).toBe(3);
  });

  it('takes a text for large above ten lines or above a thousand characters', () => {
    expect(isLarge(lines(MOST_LINES))).toBe(false);
    expect(isLarge(lines(MOST_LINES + 1))).toBe(true);
    expect(isLarge('x'.repeat(MOST_CHARACTERS))).toBe(false);
    expect(isLarge('x'.repeat(MOST_CHARACTERS + 1))).toBe(true);
  });

  it('makes the line ends of every system the same', () => {
    expect(normalized('a\r\nb\rc\nd')).toBe('a\nb\nc\nd');
  });

  it('gives a pasted text a placeholder with its number and its size', () => {
    const paste = pasted('a\r\nb\r\nc', [], describeIt);

    expect(paste).toEqual({
      number: 1,
      placeholder: '[Text #1 3/5]',
      text: 'a\nb\nc',
      lines: 3,
      characters: 5,
    });
  });

  it('numbers each further pasted text after the highest number in use', () => {
    const first = pasted('one', [], describeIt);
    const third = { ...pasted('three', [], describeIt), number: 3 };

    expect(pasted('next', [first, third], describeIt).number).toBe(4);
  });

  it('puts every text in the place of its placeholder', () => {
    const first = pasted('FIRST\nTEXT', [], describeIt);
    const second = pasted('SECOND', [first], describeIt);
    const draft = `Compare ${second.placeholder} with ${first.placeholder}, please.`;

    expect(expanded(draft, [first, second])).toBe('Compare SECOND with FIRST\nTEXT, please.');
  });

  it('leaves a pasted text alone that itself contains a placeholder', () => {
    const second = pasted('SECOND', [{ ...pasted('x', [], describeIt) }], describeIt);
    const first = pasted(`mentions ${second.placeholder}`, [], describeIt);

    expect(expanded(first.placeholder, [first, second])).toBe(`mentions ${second.placeholder}`);
  });

  it('leaves a draft without placeholders as it is', () => {
    const paste = pasted('TEXT', [], describeIt);

    expect(expanded('nothing here', [paste])).toBe('nothing here');
    expect(expanded('', [paste])).toBe('');
  });

  it('drops a pasted text whose placeholder was deleted or damaged', () => {
    const first = pasted('one', [], describeIt);
    const second = pasted('two', [first], describeIt);

    expect(present([first, second], `keep ${second.placeholder}`)).toEqual([second]);
    expect(present([first], first.placeholder.slice(1))).toEqual([]);
  });

  it('takes the placeholder of a removed text out of the draft', () => {
    const paste = pasted('one', [], describeIt);

    expect(without(`a ${paste.placeholder} b`, paste)).toBe('a  b');
  });
});
