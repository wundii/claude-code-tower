import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Bridge } from './bridge';
import { EXAMPLE_NEW_FOLDER } from './bridge/example';
import type { Session } from './bridge';
import { PROJECTS_PAUSE_MS, ProjectsState } from './projects.svelte';

function emptyBridge(overrides: Partial<Bridge> = {}): Bridge {
  return { ...createExampleBridge({ empty: true }), ...overrides };
}

describe('ProjectsState', () => {
  it('reads the projects from the core', async () => {
    const projects = new ProjectsState(createExampleBridge(), vi.fn());

    await projects.load();

    expect(projects.list.length).toBeGreaterThan(1);
    expect(projects.selectedPath).toBeNull();
  });

  it('reads the projects once for many changes of sessions', async () => {
    vi.useFakeTimers();
    try {
      let changed: (session: Session) => void = () => {};
      const listProjects = vi.fn(async () => []);
      new ProjectsState(
        emptyBridge({ listProjects, onSessionChanged: (listener) => (changed = listener) }),
        vi.fn(),
      );

      for (let time = 0; time < 5; time += 1) changed({} as Session);
      expect(listProjects).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(PROJECTS_PAUSE_MS);

      expect(listProjects).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('adds the folder the user picked and selects it', async () => {
    const projects = new ProjectsState(emptyBridge(), vi.fn());

    await projects.addFromDialog();

    expect(projects.list.map((project) => project.path)).toEqual([EXAMPLE_NEW_FOLDER]);
    expect(projects.selectedPath).toBe(EXAMPLE_NEW_FOLDER);
  });

  it('selects the existing project if the folder already is one', async () => {
    const projects = new ProjectsState(emptyBridge(), vi.fn());
    await projects.addFromDialog();
    projects.selectedPath = null;

    await projects.addFromDialog();

    expect(projects.list).toHaveLength(1);
    expect(projects.selectedPath).toBe(EXAMPLE_NEW_FOLDER);
  });

  it('changes nothing if the user cancels the dialog', async () => {
    const projects = new ProjectsState(emptyBridge({ chooseFolder: async () => null }), vi.fn());

    await projects.addFromDialog();

    expect(projects.list).toEqual([]);
  });

  it('reports the error of the core if the folder cannot be added', async () => {
    const reportError = vi.fn();
    const bridge = emptyBridge({ chooseFolder: async () => 'nothing' });
    const projects = new ProjectsState(bridge, reportError);

    await projects.addFromDialog();

    expect(reportError).toHaveBeenCalledWith({ kind: 'notAFolder', path: 'nothing' });
    expect(projects.list).toEqual([]);
  });

  it('treats an unexpected failure as a storage error', async () => {
    const failing = emptyBridge({
      addProject: async () => {
        throw new Error('boom');
      },
    });
    const reportError = vi.fn();
    const projects = new ProjectsState(failing, reportError);

    await projects.addFromDialog();

    expect(reportError).toHaveBeenCalledWith({ kind: 'storage', reason: 'Error: boom' });
  });

  it('removes a project and drops the selection of it', async () => {
    const projects = new ProjectsState(emptyBridge(), vi.fn());
    await projects.addFromDialog();

    await projects.remove(EXAMPLE_NEW_FOLDER);

    expect(projects.list).toEqual([]);
    expect(projects.selectedPath).toBeNull();
  });
});
