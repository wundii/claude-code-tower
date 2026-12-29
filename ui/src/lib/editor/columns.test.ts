import { describe, expect, it } from 'vitest';
import {
  dropColumn,
  edgesOf,
  gapTo,
  moveBlock,
  putIn,
  takeOut,
  textOf,
  blankBefore,
  stepFrom,
} from './columns';

const LINES = ['$a  = 1;', '$bb = 22;', '', '$c  = 3;'];
const VALUES = { top: 0, bottom: 1, left: 6, right: 7 };

describe('a block of columns', () => {
  it('has its edges whichever corner it was begun at', () => {
    const block = { anchorLine: 4, anchorColumn: 7, headLine: 2, headColumn: 3 };

    expect(edgesOf(block)).toEqual({ top: 2, bottom: 4, left: 3, right: 7 });
  });

  it('holds less where a line is shorter', () => {
    expect(textOf(LINES, { top: 0, bottom: 3, left: 6, right: 9 }, 4)).toEqual([
      '1;',
      '22;',
      '',
      '3;',
    ]);
  });

  it('counts a tab as wide as it is drawn', () => {
    expect(textOf(['\tab', '    ab'], { top: 0, bottom: 1, left: 4, right: 5 }, 4)).toEqual([
      'a',
      'a',
    ]);
  });

  it('is taken out of its lines only', () => {
    expect(takeOut(LINES, VALUES, 4)).toEqual(['$a  = ;', '$bb = 2;', '', '$c  = 3;']);
  });

  it('is put in with spaces where a line is too short', () => {
    expect(putIn(['abcdef', 'a', ''], ['X', 'YY', 'Z'], 0, 3, 4)).toEqual([
      'abcX def',
      'a  YY',
      '   Z',
    ]);
  });

  it('fills up a line up to a column', () => {
    expect(gapTo('\ta', 7, 4)).toBe('  ');
    expect(gapTo('abc', 2, 4)).toBe('');
  });
});

describe('moving a block', () => {
  const table = ['one  1', 'two  2', 'six  6'];
  const numbers = { top: 0, bottom: 2, left: 5, right: 6 };

  it('puts a column before another one', () => {
    const { lines, edges } = moveBlock(table, numbers, 0, 0, 4);

    expect(lines).toEqual(['1one  ', '2two  ', '6six  ']);
    expect(edges).toEqual({ top: 0, bottom: 2, left: 0, right: 1 });
  });

  it('adds lines at the end of the file where it needs them', () => {
    const { lines } = moveBlock(table, numbers, 1, 5, 4);

    expect(lines).toEqual(['one  ', 'two  1', 'six  2', '     6']);
  });

  it('leaves the block where it was when it copies', () => {
    expect(
      moveBlock(['ab'], { top: 0, bottom: 0, left: 0, right: 1 }, 0, 2, 4, true).lines,
    ).toEqual(['aba']);
  });

  it('does not leave the page', () => {
    expect(moveBlock(table, numbers, -1, -1, 4).edges).toMatchObject({ top: 0, left: 0 });
  });

  it('lands where it was dropped, behind itself, too', () => {
    const block = { top: 0, bottom: 1, left: 2, right: 4 };

    expect(dropColumn(block, 0, 7)).toBe(5);
    expect(dropColumn(block, 1, 1)).toBe(1);
    expect(dropColumn(block, 0, 3)).toBe(2);
    expect(dropColumn(block, 5, 7)).toBe(7);
  });
});

describe('the steps of the indentation', () => {
  it('are the next and the one before', () => {
    expect([stepFrom(0, 4, 1), stepFrom(5, 4, 1), stepFrom(8, 4, 1)]).toEqual([4, 8, 12]);
    expect([stepFrom(0, 4, -1), stepFrom(5, 4, -1), stepFrom(8, 4, -1)]).toEqual([0, 4, 4]);
  });

  it('go back only as far as every line is blank', () => {
    expect(blankBefore(['a   x', 'ab  x', 'a'], 4, 4, 4)).toBe(2);
    expect(blankBefore(['abcdx'], 4, 4, 4)).toBe(0);
  });
});
