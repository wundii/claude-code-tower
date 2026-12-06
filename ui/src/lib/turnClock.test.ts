import { describe, expect, it } from 'vitest';
import type { Entry } from './bridge';
import { clockText, shortCount, turnStartSeconds } from './turnClock';

const user = (sentSeconds: number | null): Entry => ({ kind: 'user', text: 'Go', sentSeconds });
const tool = (name: string, outcome: 'running' | 'succeeded'): Entry =>
  ({
    kind: 'tool',
    id: name,
    name,
    summary: `${name} it`,
    outcome,
    steps: [],
    task: null,
  }) as Entry;

describe('turn clock', () => {
  it('takes the time of the last message of the user for the start of the turn', () => {
    expect(
      turnStartSeconds([user(10), tool('Read', 'succeeded'), user(50), tool('Bash', 'running')]),
    ).toBe(50);
  });

  it('does not know the start without a message or without its time', () => {
    expect(turnStartSeconds([])).toBeNull();
    expect(turnStartSeconds([user(null)])).toBeNull();
  });

  it('writes a length of time like a clock', () => {
    expect(clockText(7)).toBe('0:07');
    expect(clockText(750)).toBe('12:30');
    expect(clockText(3723)).toBe('1:02:03');
    expect(clockText(-3)).toBe('0:00');
  });

  it('writes a count in short', () => {
    expect(shortCount(870, 'de')).toBe('870');
    expect(shortCount(2340, 'de')).toBe('2,3k');
    expect(shortCount(2340, 'en')).toBe('2.3k');
    expect(shortCount(1_250_000, 'de')).toBe('1,3M');
  });
});
