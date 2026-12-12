import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Bridge, ResumableSession, TimelineEntry } from './bridge';
import { ProjectOverviewState } from './projectOverview.svelte';

const PROJECT = { path: '/home/beispiel/Projekte/claude-code-tower', folderMissing: false };

function change(subject: string): TimelineEntry {
  return {
    projectPath: PROJECT.path,
    sessionId: 'beispiel-1',
    sessionTitle: null,
    event: { kind: 'fileChanged', subject, atSeconds: null, toolId: subject, failed: false },
  };
}

function earlier(sessionId: string): ResumableSession {
  return {
    sessionId,
    title: sessionId,
    lastActiveSeconds: 0,
    lastPrompt: null,
    runningOutside: false,
  };
}

describe('ProjectOverviewState', () => {
  it('shows the latest eight changes, the newest first', async () => {
    const all = Array.from({ length: 10 }, (_, index) => change(`file-${index}`));
    const bridge: Bridge = { ...createExampleBridge(), loadProjectTimeline: async () => all };
    const overview = new ProjectOverviewState(bridge);

    await overview.show(PROJECT);

    expect(overview.changes.map((entry) => entry.event.subject)).toEqual([
      'file-9',
      'file-8',
      'file-7',
      'file-6',
      'file-5',
      'file-4',
      'file-3',
      'file-2',
    ]);
    expect(overview.loading).toBe(false);
  });

  it('offers the five most recent earlier sessions', async () => {
    const all = ['a', 'b', 'c', 'd', 'e', 'f'].map(earlier);
    const bridge: Bridge = { ...createExampleBridge(), listResumableSessions: async () => all };
    const overview = new ProjectOverviewState(bridge);

    await overview.show(PROJECT);

    expect(overview.resumable.map((session) => session.sessionId)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
    ]);
  });

  it('reads nothing for a project whose folder is gone', async () => {
    let asked = 0;
    const bridge: Bridge = {
      ...createExampleBridge(),
      loadProjectTimeline: async () => {
        asked += 1;
        return [change('file')];
      },
    };
    const overview = new ProjectOverviewState(bridge);

    await overview.show({ ...PROJECT, folderMissing: true });

    expect(asked).toBe(0);
    expect(overview.changes).toEqual([]);
    expect(overview.loading).toBe(false);
  });

  it('drops an answer that belongs to an overview that is no longer shown', async () => {
    let answer: (entries: TimelineEntry[]) => void = () => {};
    const bridge: Bridge = {
      ...createExampleBridge(),
      loadProjectTimeline: (path) =>
        path === PROJECT.path
          ? new Promise((resolve) => {
              answer = resolve;
            })
          : Promise.resolve([]),
    };
    const overview = new ProjectOverviewState(bridge);

    const first = overview.show(PROJECT);
    await overview.show({ path: '/home/beispiel/Projekte/fb-dashboard', folderMissing: false });
    answer([change('late')]);
    await first;

    expect(overview.changes).toEqual([]);
  });

  it('shows nothing if the core cannot read the changes', async () => {
    const bridge: Bridge = {
      ...createExampleBridge(),
      loadProjectTimeline: () => Promise.reject(new Error('git is missing')),
    };
    const overview = new ProjectOverviewState(bridge);

    await overview.show(PROJECT);

    expect(overview.changes).toEqual([]);
    expect(overview.loading).toBe(false);
  });
});
