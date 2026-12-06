import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Bridge } from './bridge';
import { EXAMPLE_NEW_FOLDER } from './bridge/example';
import { ProjectsState } from './projects.svelte';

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
