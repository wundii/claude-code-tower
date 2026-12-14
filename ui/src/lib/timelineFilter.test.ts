import { describe, expect, it } from 'vitest';
import type { TimelineEntry, TimelineKind } from './bridge';
import { countsOf, fits, passes } from './timelineFilter';

function change(kind: TimelineKind, subject: string, failed = false): TimelineEntry {
  return {
    projectPath: '/work/tower',
    sessionId: 's1',
    sessionTitle: 'Tidy the docs',
    event: { kind, subject, atSeconds: 1, toolId: 't1', failed },
  };
}

describe('timeline filter', () => {
  it('lets every change through when nothing is narrowed', () => {
    expect(passes(change('push', 'origin main'), 'all')).toBe(true);
  });

  it('narrows to the changes of one kind', () => {
    expect(passes(change('fileChanged', '/a.md'), 'files')).toBe(true);
    expect(passes(change('commit', 'Fix'), 'files')).toBe(false);
    expect(passes(change('push', 'origin main'), 'commits')).toBe(true);
    expect(passes(change('stashDeleted', ''), 'stashes')).toBe(true);
    expect(passes(change('question', ''), 'questions')).toBe(true);
    expect(passes(change('question', ''), 'files')).toBe(false);
    expect(passes(change('branchCreated', 'fix'), 'branches')).toBe(true);
  });

  it('narrows to the changes that failed', () => {
    expect(passes(change('push', 'origin main', true), 'failed')).toBe(true);
    expect(passes(change('push', 'origin main'), 'failed')).toBe(false);
  });

  it('finds a change by its subject, kind, session or project, whatever the case', () => {
    const entry = change('fileChanged', '/work/tower/README.md');

    expect(fits(entry, 'readme', 'Datei geändert')).toBe(true);
    expect(fits(entry, 'GEÄNDERT', 'Datei geändert')).toBe(true);
    expect(fits(entry, 'tidy', 'Datei geändert')).toBe(true);
    expect(fits(entry, 'tower', 'Datei geändert')).toBe(true);
    expect(fits(entry, 'makefile', 'Datei geändert')).toBe(false);
  });

  it('needs every typed word and takes an empty search for everything', () => {
    const entry = change('fileChanged', '/work/tower/README.md');

    expect(fits(entry, 'readme tidy', 'Datei geändert')).toBe(true);
    expect(fits(entry, 'readme makefile', 'Datei geändert')).toBe(false);
    expect(fits(entry, '  ', 'Datei geändert')).toBe(true);
  });

  it('counts the changes of each filter', () => {
    const counts = countsOf([
      change('fileChanged', '/a'),
      change('fileCreated', '/b'),
      change('push', 'origin', true),
    ]);

    expect(counts).toEqual({
      all: 3,
      files: 2,
      branches: 0,
      commits: 1,
      stashes: 0,
      questions: 0,
      failed: 1,
    });
  });
});
