import { describe, expect, it } from 'vitest';
import type { Entry, ToolOutcome } from './bridge';
import { pdfsBelow, picturesBelow } from './picturesBelow';

function picture(id: string, written = false, outcome: ToolOutcome = 'succeeded'): Entry {
  return {
    kind: 'tool',
    id,
    name: written ? 'Write' : 'Read',
    summary: '',
    outcome,
    steps: [],
    task: null,
    picture: { path: `/${id}.png`, written },
  };
}

/** The ids of the pictures below each line, by the id of the line. */
function ids(conversation: Entry[]): Record<string, string[]> {
  return Object.fromEntries(
    [...picturesBelow(conversation)].map(([line, calls]) => [line, calls.map((call) => call.id)]),
  );
}

const ANSWER: Entry = { kind: 'assistant', text: 'Und weiter.', streaming: false };

describe('picturesBelow', () => {
  it('puts pictures that were read in a row below the last of them', () => {
    expect(ids([picture('a'), picture('b')])).toEqual({ b: ['a', 'b'] });
  });

  it('starts anew after anything else', () => {
    expect(ids([picture('a'), ANSWER, picture('b')])).toEqual({ a: ['a'], b: ['b'] });
  });

  it('leaves a picture that was written below its own line', () => {
    const conversation = [picture('a'), picture('b', true), picture('c', true), picture('d')];

    expect(ids(conversation)).toEqual({ a: ['a'], b: ['b'], c: ['c'], d: ['d'] });
  });

  it('shows nothing of a call that runs or failed', () => {
    const conversation = [
      picture('a'),
      picture('b', false, 'failed'),
      picture('c', false, 'running'),
      picture('d', true, 'running'),
    ];

    expect(ids(conversation)).toEqual({ c: ['a'] });
  });
});

describe('pdfsBelow', () => {
  const pdf = (id: string, path: string, outcome: ToolOutcome = 'succeeded'): Entry => ({
    ...(picture(id, false, outcome) as Extract<Entry, { kind: 'tool' }>),
    picture: { path, written: false },
  });

  it('puts a PDF that is read in several calls below the last of them', () => {
    const conversation = [pdf('a', '/x.pdf'), pdf('b', '/x.pdf'), pdf('c', '/y.PDF')];

    expect([...pdfsBelow(conversation)]).toEqual([
      ['b', '/x.pdf'],
      ['c', '/y.PDF'],
    ]);
  });

  it('shows it again after anything else, and nothing of a call that failed', () => {
    const conversation = [
      pdf('a', '/x.pdf'),
      ANSWER,
      pdf('b', '/x.pdf'),
      pdf('c', '/z.pdf', 'failed'),
    ];

    expect([...pdfsBelow(conversation).keys()]).toEqual(['a', 'b']);
  });

  it('is no picture', () => {
    expect(ids([picture('a'), pdf('b', '/x.pdf'), picture('c')])).toEqual({ a: ['a'], c: ['c'] });
  });
});
