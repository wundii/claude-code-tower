import { describe, expect, it } from 'vitest';
import type { Entry } from './bridge';
import {
  ago,
  endOfFirstLine,
  historyOf,
  isOnFirstLine,
  isOnLastLine,
  searchHistory,
  stepNewer,
  stepOlder,
  textOfWalk,
} from './inputHistory';

function user(text: string, sentSeconds: number | null = null): Entry {
  return { kind: 'user', text, sentSeconds };
}

/** Earlier inputs without a known time, in the given order. */
function inputs(...texts: string[]) {
  return texts.map((text) => ({ text, sentSeconds: null }));
}

function textsOf(entries: { text: string }[]): string[] {
  return entries.map((entry) => entry.text);
}

function assistant(text: string): Entry {
  return { kind: 'assistant', text, streaming: false };
}

describe('historyOf', () => {
  it('lists what the user wrote, the newest first', () => {
    const entries = [user('eins'), assistant('Antwort'), user('zwei'), user('drei')];

    const history = historyOf(entries);

    expect(textsOf(history)).toEqual(['drei', 'zwei', 'eins']);
  });

  it('leaves out what Claude wrote', () => {
    const entries = [assistant('Antwort'), user('Frage')];

    const history = historyOf(entries);

    expect(textsOf(history)).toEqual(['Frage']);
  });

  it('shows a text that was sent several times once, at its newest place', () => {
    const entries = [user('weiter'), user('Frage'), user('weiter')];

    const history = historyOf(entries);

    expect(textsOf(history)).toEqual(['weiter', 'Frage']);
  });

  it('leaves out empty and blank messages', () => {
    const entries = [user(''), user('Frage'), user('  \n ')];

    const history = historyOf(entries);

    expect(textsOf(history)).toEqual(['Frage']);
  });

  it('knows when an input was sent', () => {
    const entries = [user('Frage', 1_800_000_000)];

    const history = historyOf(entries);

    expect(history).toEqual([{ text: 'Frage', sentSeconds: 1_800_000_000 }]);
  });

  it('gives a text that was sent several times the time of its newest sending', () => {
    const entries = [user('weiter', 1_800_000_000), user('weiter', 1_800_000_500)];

    const history = historyOf(entries);

    expect(history).toEqual([{ text: 'weiter', sentSeconds: 1_800_000_500 }]);
  });

  it('has no time for an input whose time is not known', () => {
    const entries = [user('alt', null)];

    const history = historyOf(entries);

    expect(history[0]?.sentSeconds).toBeNull();
  });

  it('has no time for a message that waits for the end of the turn', () => {
    const history = historyOf([], ['wartet']);

    expect(history).toEqual([{ text: 'wartet', sentSeconds: null }]);
  });

  it('puts the messages that wait for the end of the turn before the conversation', () => {
    const entries = [user('gesendet')];

    const history = historyOf(entries, ['wartet', 'wartet auch']);

    expect(textsOf(history)).toEqual(['wartet auch', 'wartet', 'gesendet']);
  });
});

describe('searchHistory', () => {
  const history = inputs('Schreib Tests für die Projektliste', 'Welche Befehle hat das Makefile?');

  it('finds every input for a blank query', () => {
    const matches = searchHistory(history, '  ');

    expect(textsOf(matches)).toEqual(textsOf(history));
  });

  it('finds the inputs that contain all words, in any order', () => {
    const matches = searchHistory(history, 'projektliste tests');

    expect(matches.map((match) => match.text)).toEqual(['Schreib Tests für die Projektliste']);
  });

  it('makes no difference between upper and lower case', () => {
    const matches = searchHistory(history, 'MAKEFILE');

    expect(matches.map((match) => match.text)).toEqual(['Welche Befehle hat das Makefile?']);
  });

  it('finds nothing if one of the words occurs nowhere', () => {
    const matches = searchHistory(history, 'tests makefile');

    expect(matches).toEqual([]);
  });

  it('keeps the order of the history', () => {
    const matches = searchHistory(history, 'e');

    expect(textsOf(matches)).toEqual(textsOf(history));
  });

  it('keeps the time of the inputs it finds', () => {
    const matches = searchHistory([{ text: 'Frage', sentSeconds: 1_800_000_000 }], 'frage');

    expect(matches[0]?.sentSeconds).toBe(1_800_000_000);
  });

  it('marks the pieces that fit the query', () => {
    const matches = searchHistory(inputs('Welche Befehle?'), 'befehle');

    expect(matches[0]?.parts).toEqual([
      { text: 'Welche ', matched: false },
      { text: 'Befehle', matched: true },
      { text: '?', matched: false },
    ]);
  });

  it('marks nothing for a blank query', () => {
    const matches = searchHistory(inputs('Frage'), '');

    expect(matches[0]?.parts).toEqual([{ text: 'Frage', matched: false }]);
  });

  it('marks pieces that overlap as one', () => {
    const matches = searchHistory(inputs('abcd'), 'abc bcd');

    expect(matches[0]?.parts).toEqual([{ text: 'abcd', matched: true }]);
  });
});

describe('the walk through the history', () => {
  const history = inputs('drei', 'zwei', 'eins');

  it('begins at the newest input', () => {
    const walk = stepOlder(history, null, '');

    expect(textOfWalk(history, walk, '')).toBe('drei');
  });

  it('goes to the input before with every step', () => {
    const first = stepOlder(history, null, '');

    const second = stepOlder(history, first, 'drei');

    expect(textOfWalk(history, second, '')).toBe('zwei');
  });

  it('stays at the oldest input', () => {
    const oldest = { index: 2, unsent: '' };

    const walk = stepOlder(history, oldest, 'eins');

    expect(walk).toBe(oldest);
  });

  it('does not begin without earlier inputs', () => {
    const walk = stepOlder([], null, 'getippt');

    expect(walk).toBeNull();
  });

  it('goes back to the newer input', () => {
    const walk = stepNewer({ index: 2, unsent: '' });

    expect(textOfWalk(history, walk, '')).toBe('zwei');
  });

  it('ends past the newest input', () => {
    const walk = stepNewer({ index: 0, unsent: 'getippt' });

    expect(walk).toBeNull();
  });

  it('keeps the unsent text over several steps', () => {
    const first = stepOlder(history, null, 'getippt');

    const second = stepOlder(history, first, 'drei');

    expect(second?.unsent).toBe('getippt');
  });

  it('shows the unsent text if the shown input is gone', () => {
    const text = textOfWalk(inputs('drei'), { index: 2, unsent: 'getippt' }, '');

    expect(text).toBe('getippt');
  });
});

describe('the caret', () => {
  const text = 'eins\nzwei\ndrei';

  it('is on the first line before the first line break', () => {
    expect(isOnFirstLine(text, 4)).toBe(true);
  });

  it('is not on the first line after a line break', () => {
    expect(isOnFirstLine(text, 5)).toBe(false);
  });

  it('is on the last line after the last line break', () => {
    expect(isOnLastLine(text, 10)).toBe(true);
  });

  it('is not on the last line before a line break', () => {
    expect(isOnLastLine(text, 9)).toBe(false);
  });

  it('is on the first and the last line of an empty text', () => {
    expect(isOnFirstLine('', 0) && isOnLastLine('', 0)).toBe(true);
  });

  it('finds the end of the first line', () => {
    expect(endOfFirstLine(text)).toBe(4);
  });

  it('takes the end of the text as the end of its only line', () => {
    expect(endOfFirstLine('eins')).toBe(4);
  });
});

describe('ago', () => {
  // Noon in the middle of a year, so no time zone moves the date into another year.
  const NOW = Date.UTC(2026, 5, 15, 12, 0, 0) / 1000;
  const MINUTE = 60;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  it('tells less than a minute as no minutes', () => {
    expect(ago(NOW - 59, NOW, 'de')).toBe('vor 0 Minuten');
  });

  it('tells a full minute as one minute', () => {
    expect(ago(NOW - MINUTE, NOW, 'de')).toBe('vor 1 Minute');
  });

  it('tells up to an hour in minutes', () => {
    expect(ago(NOW - 59 * MINUTE - 59, NOW, 'de')).toBe('vor 59 Minuten');
  });

  it('tells a full hour as one hour', () => {
    expect(ago(NOW - HOUR, NOW, 'de')).toBe('vor 1 Stunde');
  });

  it('tells up to a day in hours', () => {
    expect(ago(NOW - 23 * HOUR - 59 * MINUTE, NOW, 'de')).toBe('vor 23 Stunden');
  });

  it('tells a full day as one day', () => {
    expect(ago(NOW - DAY, NOW, 'de')).toBe('vor 1 Tag');
  });

  it('tells five days still in days', () => {
    expect(ago(NOW - 5 * DAY, NOW, 'de')).toBe('vor 5 Tagen');
  });

  it('tells more than five days as date and time', () => {
    const sent = NOW - 5 * DAY - 1;

    const told = ago(sent, NOW, 'de');

    const dateAndTime = new Intl.DateTimeFormat('de', { dateStyle: 'medium', timeStyle: 'short' });
    expect(told).toBe(dateAndTime.format(new Date(sent * 1000)));
  });

  it('names the year of a time long ago', () => {
    const told = ago(NOW - 30 * DAY, NOW, 'de');

    expect(told).toContain('2026');
  });

  it('speaks the language it is given', () => {
    expect(ago(NOW - 3 * MINUTE, NOW, 'en')).toBe('3 minutes ago');
  });

  it('tells a time ahead of the clock as now', () => {
    expect(ago(NOW + 30, NOW, 'de')).toBe('vor 0 Minuten');
  });
});
