import { describe, expect, it } from 'vitest';
import type { GraphRow } from './bridge';
import { dotX, drawnLines, graphWidth, LANE_WIDTH, MOST_LANES } from './gitGraph';

function row(lane: number, lines: Partial<GraphRow> = {}): GraphRow {
  return { lane, colour: lane, above: [], below: [], ...lines };
}

describe('gitGraph', () => {
  it('is as wide as the most lanes side by side', () => {
    const wide = row(0, { below: [{ from: 0, to: 2, colour: 1 }] });

    expect(graphWidth([])).toBe(0);
    expect(graphWidth([null])).toBe(0);
    expect(graphWidth([row(0), wide])).toBe(3 * LANE_WIDTH);
  });

  it('draws a straight line within a lane and a curve between two', () => {
    const [straight, curve] = drawnLines(
      row(0, {
        above: [{ from: 0, to: 0, colour: 0 }],
        below: [{ from: 0, to: 1, colour: 1 }],
      }),
    );

    expect(straight!.path).toBe('M6.5 0 V14');
    expect(curve!.path).toContain('C');
    expect(curve!.colour).toBe('var(--color-lanes-two)');
  });

  it('cuts off what lies beyond the last lane', () => {
    const far = row(MOST_LANES + 2, {
      above: [{ from: MOST_LANES, to: MOST_LANES + 2, colour: 0 }],
      below: [{ from: 0, to: MOST_LANES, colour: 0 }],
    });

    expect(drawnLines(far)).toHaveLength(1);
    expect(dotX(far)).toBe(MOST_LANES * LANE_WIDTH);
    expect(graphWidth([far])).toBeLessThan((MOST_LANES + 1) * LANE_WIDTH);
  });
});
