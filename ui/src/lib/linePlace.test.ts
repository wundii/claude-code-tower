import { describe, expect, it } from 'vitest';
import { diffLines } from './diffLines';
import { editedLines, findPlace, hasPlace, placeOfChange, placeOfSection } from './linePlace';

const ROWS = diffLines(
  '@@ -3,2 +3,3 @@\n eins\n+zwei\n drei\n@@ -20,2 +21,2 @@\n-alt\n+neu\n ende\n',
)!.rows;

/** Only the first line of a place is new. */
const NEW = { runs: [{ at: 0, count: 1 }], first: 0 };

describe('placeOfSection', () => {
  it('gives the lines of the first section in the new state', () => {
    expect(placeOfSection(ROWS)).toEqual({
      from: 3,
      lines: ['eins', 'zwei', 'drei'],
      edits: { runs: [{ at: 1, count: 1 }], first: 1 },
    });
  });

  it('gives the lines of a later section', () => {
    const at = ROWS.map((row) => row.kind).lastIndexOf('section');

    expect(placeOfSection(ROWS, at)).toEqual({ from: 21, lines: ['neu', 'ende'], edits: NEW });
  });

  it('has no place in a new file or where nothing is left', () => {
    expect(placeOfSection(diffLines('@@ -0,0 +1 @@\n+neu\n')!.rows)).toBeNull();
    expect(placeOfSection(diffLines('@@ -3 +2,0 @@\n-alt\n')!.rows)).toBeNull();
    expect(placeOfSection([])).toBeNull();
  });
});

describe('placeOfChange', () => {
  it('begins at the first section and names the others', () => {
    expect(placeOfChange(ROWS)).toEqual({
      from: 3,
      lines: ['eins', 'zwei', 'drei'],
      edits: { runs: [{ at: 1, count: 1 }], first: 1 },
      others: [{ from: 21, lines: ['neu', 'ende'], edits: NEW }],
    });
  });

  it('is the one section of a change with one, and nothing where nothing is left', () => {
    expect(placeOfChange(diffLines('@@ -3,1 +3,2 @@\n eins\n+zwei\n')!.rows)).toEqual({
      from: 3,
      lines: ['eins', 'zwei'],
      edits: { runs: [{ at: 1, count: 1 }], first: 1 },
    });
    expect(placeOfChange(diffLines('@@ -0,0 +1 @@\n+neu\n')!.rows)).toBeNull();
  });

  it('leaves out a section of which nothing is left', () => {
    const rows = diffLines('@@ -3 +2,0 @@\n-alt\n@@ -20,2 +19,2 @@\n-alt\n+neu\n ende\n')!.rows;

    expect(placeOfChange(rows)).toEqual({ from: 19, lines: ['neu', 'ende'], edits: NEW });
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

  it('says whether the lines still stand somewhere', () => {
    expect(hasPlace('1\n2\n3\na\nb\n', place)).toBe(true);
    expect(hasPlace('x\ny\nz\nu\n', place)).toBe(false);
  });

  it('is a single line when only its number is known', () => {
    expect(findPlace('x\ny\nz\n', { from: 2, lines: [] })).toEqual({ from: 2, to: 2 });
  });
});

describe('editedLines', () => {
  const place = {
    from: 2,
    lines: ['a', 'neu', 'b', 'auch'],
    edits: {
      runs: [
        { at: 1, count: 1 },
        { at: 3, count: 1 },
      ],
      first: 1,
    },
  };

  it('are only the changed ones, also where they moved to', () => {
    expect(editedLines('x\ny\na\nneu\nb\nauch\n', place)).toEqual([
      { from: 4, to: 4 },
      { from: 6, to: 6 },
    ]);
  });

  it('leave out what was changed again since', () => {
    expect(editedLines('x\na\nneu\nb\nanders\n', place)).toEqual([{ from: 3, to: 3 }]);
    expect(editedLines('x\ny\n', { from: 2, lines: [] })).toEqual([]);
  });
});
