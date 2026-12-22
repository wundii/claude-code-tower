import { describe, expect, it } from 'vitest';
import { placeInView } from './scrollPlace';

describe('placeInView', () => {
  it('puts an entry that fits into the middle of the view', () => {
    expect(placeInView(200, 600)).toBe('center');
    expect(placeInView(600, 600)).toBe('center');
  });

  it('starts an entry that is higher than the view at the top', () => {
    expect(placeInView(900, 600)).toBe('start');
  });
});
