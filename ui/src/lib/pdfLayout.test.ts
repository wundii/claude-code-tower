import { describe, expect, it } from 'vitest';
import { PAGE_GAP, pageAt, paperOf, scaleFor, stepped, topsOf } from './pdfLayout';

const A4 = { width: 595, height: 842 };
const WIDE = { width: 842, height: 595 };

describe('scaleFor', () => {
  it('fits the widest page into the width', () => {
    const room = { width: 842 + 2 * PAGE_GAP, height: 400 };

    expect(scaleFor('width', [A4, WIDE], room)).toBe(1);
  });

  it('fits a whole page into the room', () => {
    const room = { width: 5000, height: 421 + 2 * PAGE_GAP };

    expect(scaleFor('page', [A4], room)).toBe(0.5);
  });

  it('takes a chosen size as it is, and stays usable without room', () => {
    expect(scaleFor(1.5, [A4], { width: 0, height: 0 })).toBe(1.5);
    expect(scaleFor('width', [A4], { width: 0, height: 0 })).toBeGreaterThan(0);
  });
});

describe('stepped', () => {
  it('grows and shrinks up to its limits', () => {
    expect(stepped(stepped(1, true), false)).toBeCloseTo(1);
    expect(stepped(6, true)).toBe(6);
    expect(stepped(0.2, false)).toBe(0.2);
  });
});

describe('pageAt', () => {
  const tops = topsOf([A4, A4, A4], 1);

  it('puts the pages below one another', () => {
    expect(tops).toEqual([PAGE_GAP, 842 + 2 * PAGE_GAP, 2 * 842 + 3 * PAGE_GAP]);
  });

  it('names the page that takes the upper part of the view', () => {
    expect(pageAt(tops, 0, 600)).toBe(1);
    expect(pageAt(tops, 700, 600)).toBe(2);
    expect(pageAt(tops, 5000, 600)).toBe(3);
  });
});

describe('paperOf', () => {
  it('names formats people know, upright or not, and measures the others', () => {
    expect(paperOf(A4)).toBe('A4');
    expect(paperOf(WIDE)).toBe('A4');
    expect(paperOf({ width: 612, height: 792 })).toBe('Letter');
    expect(paperOf({ width: 283.5, height: 283.5 })).toBe('100 × 100 mm');
  });
});
