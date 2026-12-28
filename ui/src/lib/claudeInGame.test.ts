import { describe, expect, it } from 'vitest';
import type { AccountUsage, SessionState } from './bridge';
import { claudeInGame } from './claudeInGame';

const NOW = 1_800_000_000;

const session = (state: SessionState, turnTokens = 0, muted = false) => ({
  state,
  turnTokens,
  muted,
});

const usage = (minutesLeft: number | null, usedPercent = 40): AccountUsage => ({
  account: 'main',
  fiveHour: minutesLeft === null ? null : { usedPercent, resetsAtSeconds: NOW + minutesLeft * 60 },
  sevenDay: { usedPercent: 10, resetsAtSeconds: NOW + 100_000 },
  models: [],
});

describe('claudeInGame', () => {
  it('says whether Claude works, asks or is done', () => {
    const app = (state: SessionState) => claudeInGame(session(state), [], undefined, NOW).app;

    expect(app('working')).toBe('work');
    expect(app('needsYou')).toBe('ask');
    expect(app('yourTurn')).toBe('done');
    expect(app('resting')).toBe('done');
  });

  it('asks for another session too, unless it is muted', () => {
    const app = (muted: boolean) =>
      claudeInGame(session('working'), [session('needsYou', 0, muted)], undefined, NOW).app;

    expect(app(false)).toBe('ask');
    expect(app(true)).toBe('work');
  });

  it('tells how far the five hours are and how much is used', () => {
    expect(claudeInGame(session('working'), [], usage(120), NOW)).toMatchObject({
      clock: 180,
      used: 40,
    });
  });

  it('is day once the five hours are over', () => {
    const clock = (state: SessionState, minutesLeft: number | null) =>
      claudeInGame(session(state), [], usage(minutesLeft), NOW).clock;

    expect(clock('yourTurn', -5)).toBe(300);
    expect(clock('yourTurn', null)).toBe(300);
    expect(clock('working', -5)).toBe(0);
  });

  it('stays night with a full pile where no limits are known', () => {
    expect(claudeInGame(session('yourTurn'), [], undefined, NOW)).toMatchObject({
      clock: 0,
      used: 0,
    });
  });

  it('lights a lantern for each 1500 tokens and all of them after the turn', () => {
    const lit = (state: SessionState, tokens: number) =>
      claudeInGame(session(state, tokens), [], undefined, NOW).prog;

    expect(lit('working', 1499)).toBe(0);
    expect(lit('working', 4500)).toBe(3);
    expect(lit('working', 90_000)).toBe(6);
    expect(lit('yourTurn', 10)).toBe(6);
  });
});
