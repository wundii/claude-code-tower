import { describe, expect, it } from 'vitest';
import { createExampleBridge, type Bridge } from './bridge';
import { EXAMPLE_PROJECT_WITH_SESSIONS } from './bridge/example';
import { TimelineState } from './timeline.svelte';

/** The title of the example session that has a timeline. */
const CHANGED_SOMETHING = 'Welche Befehle hat das Makefile?';

async function example() {
  const bridge = createExampleBridge();
  const sessions = await bridge.listSessions();
  const projects = await bridge.listProjects();

  return {
    bridge,
    first: sessions.find((session) => session.title === CHANGED_SOMETHING)!,
    other: sessions.find((session) => session.title !== CHANGED_SOMETHING)!,
    project: projects.find((project) => project.path === EXAMPLE_PROJECT_WITH_SESSIONS)!,
  };
}

describe('TimelineState', () => {
  it('shows what a session changed, the oldest first', async () => {
    const { bridge, first } = await example();
    const timeline = new TimelineState(bridge);

    await timeline.openSession(first, 'Titel');

    expect(timeline.loaded).toBe(true);
    expect(timeline.entries[0]?.event.kind).toBe('branchCreated');
    expect(timeline.entries.at(-1)?.event.kind).toBe('push');
  });

  it('is empty for a session that changed nothing', async () => {
    const { bridge, other } = await example();
    const timeline = new TimelineState(bridge);

    await timeline.openSession(other, 'Titel');

    expect(timeline.entries).toEqual([]);
  });

  it('shows what the sessions of a project changed', async () => {
    const { bridge, project } = await example();
    const timeline = new TimelineState(bridge);

    await timeline.openProject(project);

    expect(timeline.scope).toEqual({ kind: 'project', path: project.path, name: project.name });
    expect(timeline.entries.length).toBeGreaterThan(0);
  });

  it('drops an answer that comes after the dialog was closed', async () => {
    const { bridge, first } = await example();
    let answer: () => void = () => {};
    const slow: Bridge = {
      ...bridge,
      loadSessionTimeline: (sessionId) =>
        new Promise((resolve) => {
          answer = () => void bridge.loadSessionTimeline(sessionId).then(resolve);
        }),
    };
    const timeline = new TimelineState(slow);
    const opening = timeline.openSession(first, 'Titel');

    timeline.close();
    answer();
    await opening;

    expect(timeline.entries).toEqual([]);
  });
});
