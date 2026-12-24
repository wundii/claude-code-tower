import { describe, expect, it } from 'vitest';
import type { Entry } from './bridge';
import { findMatches, matchWithExcerpt, searchedText, stepped } from './sessionSearch';
import { SessionSearchState } from './sessionSearch.svelte';

const QUESTION: Entry = {
  kind: 'question',
  requestId: 'q1',
  questions: [
    {
      question: 'Welcher Linter soll es sein?',
      header: 'Linter',
      multiSelect: false,
      options: [
        { label: 'ESLint', description: 'Der Standard.', preview: null },
        { label: 'Biome', description: 'Schneller.', preview: null },
      ],
    },
  ],
  answer: { kind: 'given', answers: ['Biome, aber streng'] },
};

const ENTRIES: Entry[] = [
  { kind: 'user', text: 'Richte das Linting ein', sentSeconds: null },
  { kind: 'assistant', text: 'Ich richte\ndas   LINTING ein.', streaming: false },
  {
    kind: 'tool',
    id: 't1',
    name: 'Bash',
    summary: 'pnpm lint',
    outcome: 'succeeded',
    steps: [],
    task: null,
  },
  { kind: 'permission', requestId: 'r1', tool: 'Write', summary: '.eslintrc', decision: 'allowed' },
  QUESTION,
  { kind: 'notice', notice: { kind: 'processEnded' } },
  { kind: 'user', text: 'Danke, lint läuft', sentSeconds: null },
];

describe('findMatches', () => {
  it('finds the text in what the user and Claude wrote, whatever the case', () => {
    expect(findMatches(ENTRIES, 'linting', 'all')).toEqual([0, 1]);
  });

  it('finds the files a Bash command changed and what changed in them', () => {
    const entry: Entry = {
      ...(ENTRIES.find((candidate) => candidate.kind === 'tool') as Extract<
        Entry,
        { kind: 'tool' }
      >),
      changes: {
        files: [
          {
            path: '/work/src/regeln.ts',
            change: 'edited',
            language: 'typescript',
            diff: '@@ -1,1 +1,1 @@\n-const streng = false;\n+const streng = true;\n',
            added: 1,
            removed: 1,
          },
        ],
        more: 0,
      },
    };

    expect(findMatches([entry], 'src/regeln', 'all', '/work')).toEqual([0]);
    expect(findMatches([entry], 'streng = true', 'all', '/work')).toEqual([0]);
    // Neither the signs of the diff nor the folder of the project are shown.
    expect(findMatches([entry], '+const', 'all', '/work')).toEqual([]);
    expect(findMatches([entry], '/work/', 'all', '/work')).toEqual([]);
    expect(findMatches([entry], 'streng', 'prompts', '/work')).toEqual([]);
    expect(findMatches([entry], 'streng', 'all')).toEqual([]);
  });

  it('finds the text in the name and the summary of a tool call and of a permission', () => {
    expect(findMatches(ENTRIES, 'bash pnpm', 'all')).toEqual([2]);
    expect(findMatches(ENTRIES, 'eslintrc', 'all')).toEqual([3]);
  });

  it('finds the text in questions, their options and the answers', () => {
    expect(findMatches(ENTRIES, 'welcher linter', 'all')).toEqual([4]);
    expect(findMatches(ENTRIES, 'schneller', 'all')).toEqual([4]);
    expect(findMatches(ENTRIES, 'aber streng', 'all')).toEqual([4]);
  });

  it('gives the hits from the first to the last entry', () => {
    expect(findMatches(ENTRIES, 'lint', 'all')).toEqual([0, 1, 2, 3, 4, 6]);
  });

  it('looks only at what the user wrote with the lens for prompts', () => {
    expect(findMatches(ENTRIES, 'lint', 'prompts')).toEqual([0, 6]);
  });

  it("looks only at Claude's questions and their answers with the lens for questions", () => {
    expect(findMatches(ENTRIES, 'lint', 'questions')).toEqual([4]);
    expect(findMatches(ENTRIES, 'streng', 'questions')).toEqual([4]);
  });

  it('finds nothing for an empty text and in notices', () => {
    expect(findMatches(ENTRIES, '', 'all')).toEqual([]);
    expect(findMatches(ENTRIES, '   ', 'all')).toEqual([]);
    expect(searchedText(ENTRIES[5]!, 'all')).toBeNull();
  });

  it('leaves an open question without an answer searchable by its question', () => {
    const open: Entry = { ...QUESTION, answer: { kind: 'open' } };

    expect(findMatches([open], 'streng', 'all')).toEqual([]);
    expect(findMatches([open], 'biome', 'all')).toEqual([0]);
  });
});

describe('stepped', () => {
  it('goes on to the next and back to the previous hit', () => {
    expect(stepped(0, 3, 1)).toBe(1);
    expect(stepped(2, 3, -1)).toBe(1);
  });

  it('goes around at both ends', () => {
    expect(stepped(2, 3, 1)).toBe(0);
    expect(stepped(0, 3, -1)).toBe(2);
  });

  it('stays at the start without hits', () => {
    expect(stepped(0, 0, 1)).toBe(0);
  });
});

describe('matchWithExcerpt', () => {
  const matches = findMatches(ENTRIES, 'linting', 'all');

  it('finds the hit that holds the excerpt, also if line breaks became spaces', () => {
    expect(matchWithExcerpt(ENTRIES, matches, 'Ich richte das LINTING ein.')).toBe(1);
    expect(matchWithExcerpt(ENTRIES, matches, 'Richte das Linting ein')).toBe(0);
  });

  it('takes an excerpt that was cut at its ends', () => {
    expect(matchWithExcerpt(ENTRIES, matches, '…richte das LINTING…')).toBe(1);
  });

  it('gives nothing if no hit holds the excerpt', () => {
    expect(matchWithExcerpt(ENTRIES, matches, 'something else')).toBeNull();
    expect(matchWithExcerpt(ENTRIES, matches, '…')).toBeNull();
  });
});

describe('SessionSearchState', () => {
  it('is closed at first and opens without changing the text', () => {
    const search = new SessionSearchState();
    search.type('lint');

    expect(search.shown).toBe(false);
    search.open();

    expect(search.shown).toBe(true);
    expect(search.query).toBe('lint');
    expect(search.wanted).toBeNull();
  });

  it('opens for a text with the hit to start at, over the whole conversation', () => {
    const search = new SessionSearchState();
    search.look('prompts');

    search.open('limit', 'das Limit rot');

    expect(search.query).toBe('limit');
    expect(search.lens).toBe('all');
    expect(search.wanted).toBe('das Limit rot');
  });

  it('counts each time it is asked for, so the field takes the keyboard again', () => {
    const search = new SessionSearchState();

    search.open();
    search.open();

    expect(search.asked).toBe(2);
  });

  it('forgets the hit to start at when the user types, changes the lens or closes', () => {
    const search = new SessionSearchState();

    search.open('limit', 'excerpt');
    search.type('limits');
    expect(search.wanted).toBeNull();

    search.open('limit', 'excerpt');
    search.look('questions');
    expect(search.wanted).toBeNull();
    expect(search.lens).toBe('questions');

    search.open('limit', 'excerpt');
    search.close();
    expect(search.wanted).toBeNull();
    expect(search.shown).toBe(false);
  });

  it('steps through the hits and around their ends', () => {
    const search = new SessionSearchState();

    search.step(1, 3);
    search.step(1, 3);
    expect(search.position).toBe(2);

    search.step(1, 3);
    expect(search.position).toBe(0);

    search.step(-1, 3);
    expect(search.position).toBe(2);
  });
});
