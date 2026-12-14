import { describe, expect, it } from 'vitest';
import { insertionIndex, positionAfterMove } from './projectDrag';

const rows = [
  { top: 0, bottom: 40 },
  { top: 50, bottom: 90 },
  { top: 100, bottom: 140 },
];

describe('insertionIndex', () => {
  it('puts a project before the row whose upper half the pointer is in', () => {
    expect(insertionIndex(-10, rows)).toBe(0);
    expect(insertionIndex(10, rows)).toBe(0);
    expect(insertionIndex(30, rows)).toBe(1);
    expect(insertionIndex(60, rows)).toBe(1);
    expect(insertionIndex(130, rows)).toBe(3);
    expect(insertionIndex(500, rows)).toBe(3);
  });

  it('puts it first when there are no rows', () => {
    expect(insertionIndex(10, [])).toBe(0);
  });
});

describe('positionAfterMove', () => {
  it('counts the place without the project that moves', () => {
    expect(positionAfterMove(0, 3)).toBe(2);
    expect(positionAfterMove(2, 0)).toBe(0);
    expect(positionAfterMove(1, 1)).toBe(1);
    expect(positionAfterMove(1, 2)).toBe(1);
  });
});
