import { describe, expect, it } from 'vitest';
import { diffLines } from './diffLines';
import { findPlace, placeOfSection } from './linePlace';

const ROWS = diffLines(
  '@@ -3,2 +3,3 @@\n eins\n+zwei\n drei\n@@ -20,2 +21,2 @@\n-alt\n+neu\n ende\n',
)!.rows;

describe('placeOfSection', () => {
  it('gives the lines of the first section in the new state', () => {
    expect(placeOfSection(ROWS)).toEqual({ from: 3, lines: ['eins', 'zwei', 'drei'] });
  });

  it('gives the lines of a later section', () => {
    const at = ROWS.map((row) => row.kind).lastIndexOf('section');

    expect(placeOfSection(ROWS, at)).toEqual({ from: 21, lines: ['neu', 'ende'] });
  });

  it('has no place in a new file or where nothing is left', () => {
    expect(placeOfSection(diffLines('@@ -0,0 +1 @@\n+neu\n')!.rows)).toBeNull();
    expect(placeOfSection(diffLines('@@ -3 +2,0 @@\n-alt\n')!.rows)).toBeNull();
    expect(placeOfSection([])).toBeNull();
  });
});

describe('findPlace', () => {
  const place = { from: 2, lines: ['a', 'b'] };

  it('finds the lines where they were', () => {
    expect(findPlace('x\na\nb\n', place)).toEqual({ from: 2, to: 3 });
  });

  it('finds lines that moved, the closest ones first', () => {
    expect(findPlace('1\n2\n3\na\nb\n6\n7\n8\na\nb\n', place)).toEqual({ from: 4, to: 5 });
  });

  it('keeps to the old place, within the file, when the lines changed since', () => {
    expect(findPlace('x\ny\nz\nu\n', place)).toEqual({ from: 2, to: 3 });
    expect(findPlace('x\n', place)).toEqual({ from: 1, to: 1 });
  });

  it('is a single line when only its number is known', () => {
    expect(findPlace('x\ny\nz\n', { from: 2, lines: [] })).toEqual({ from: 2, to: 2 });
  });
});
