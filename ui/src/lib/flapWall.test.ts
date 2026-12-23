import { describe, expect, it } from 'vitest';
import { BOARD_ROWS, FlapWall, type WallWords } from './flapWall';
import { wallGrid } from './flapWallPaint';

const words: WallWords = {
  numbers: {
    projects: 'TWR 101',
    sessions: 'TWR 102',
    limits: 'TWR 103',
    conflicts: 'TWR 104',
    favorites: 'TWR 105',
  },
  names: {
    projects: 'PROJEKTE',
    sessions: 'SESSIONS',
    limits: 'LIMITS',
    conflicts: 'KONFLIKTE',
    favorites: 'FAVORITEN',
  },
  loading: 'LÄDT',
  ready: 'BEREIT',
  boarding: 'BOARDING',
  cleared: 'START FREI',
};
const CALL = 3;
const FIRST = 7;
const wall = () => new FlapWall(50, 22, words);

describe('FlapWall', () => {
  it('comes empty and writes its rows from top to bottom', () => {
    const board = wall();
    expect(board.read(FIRST, 0)).toBe('');
    expect(board.read(FIRST, 700)).toBe('TWR 101 PROJEKTE LÄDT');
    expect(board.read(FIRST + 4, 800)).toBe('TWR 105 FAVORITEN LÄDT');
    expect(board.read(CALL, 800)).toBe('BOARDING');
  });

  it('turns a row to ready when its part is read, and leaves the others', () => {
    const board = wall();
    board.ready('limits', 1000);
    expect(board.read(FIRST + 2, 1000)).toBe('TWR 103 LIMITS LÄDT');
    expect(board.read(FIRST + 2, 1500)).toBe('TWR 103 LIMITS BEREIT');
    expect(board.read(FIRST + 3, 1500)).toBe('TWR 104 KONFLIKTE LÄDT');
  });

  it('has every row ready before the start is cleared, even if all was read at once', () => {
    const board = wall();
    for (const part of ['projects', 'sessions', 'limits', 'conflicts', 'favorites'] as const) {
      board.ready(part, 0);
    }
    expect(board.read(FIRST + 4, 960)).toBe('TWR 105 FAVORITEN BEREIT');
  });

  it('leaves no letter of "boarding" behind when the start is cleared', () => {
    const board = wall();
    board.clear(900);
    expect(board.read(CALL, 1600)).toBe('START FREI');
  });

  it('keeps a row moving that is still being read, and stops when it is ready', () => {
    const board = wall();
    const turns = () => board.flaps.reduce((sum, flap) => sum + flap.turns.length, 0);
    const written = turns();
    board.advance(1000);
    expect(turns()).toBe(written);
    board.advance(1400);
    expect(turns()).toBeGreaterThan(written);

    board.ready('projects', 1330);
    board.advance(4000);
    expect(board.read(FIRST, 4000)).toBe('TWR 101 PROJEKTE BEREIT');
  });
});

describe('wallGrid', () => {
  it.each([
    [1280, 800],
    [800, 600],
    [3440, 1440],
    [700, 1200],
  ])('covers a window of %i × %i and has room for the board', (width, height) => {
    const grid = wallGrid(width, height);
    expect(grid.columns * grid.flapWidth).toBeGreaterThanOrEqual(width - 1);
    expect(grid.rows * grid.flapHeight).toBeGreaterThanOrEqual(height - 1);
    expect(grid.columns).toBeGreaterThanOrEqual(wall().width);
    expect(grid.rows).toBeGreaterThanOrEqual(BOARD_ROWS);
  });
});
