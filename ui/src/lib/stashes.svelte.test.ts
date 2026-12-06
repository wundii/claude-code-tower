import { describe, expect, it } from 'vitest';
import { createExampleBridge, type Bridge, type Project } from './bridge';
import { StashesState } from './stashes.svelte';

async function projectWithStashes(bridge: Bridge): Promise<Project> {
  const projects = await bridge.listProjects();
  const project = projects.find((candidate) => candidate.stashes > 0);
  if (!project) throw new Error('the example has no project with stashes');

  return project;
}

describe('StashesState', () => {
  it('shows the stashes of the project with the newest selected', async () => {
    const bridge = createExampleBridge();
    const stashes = new StashesState(bridge);

    await stashes.open(await projectWithStashes(bridge));

    expect(stashes.list).toHaveLength(2);
    expect(stashes.selectedIndex).toBe(0);
    expect(stashes.content?.diff).toContain('usage.ts');
  });

  it('shows what another stash contains when it is selected', async () => {
    const bridge = createExampleBridge();
    const stashes = new StashesState(bridge);
    await stashes.open(await projectWithStashes(bridge));

    await stashes.select(1);

    expect(stashes.content?.diff).toContain('projects.ts');
  });

  it('says that a stash is gone', async () => {
    const bridge = createExampleBridge();
    const stashes = new StashesState(bridge);
    await stashes.open(await projectWithStashes(bridge));

    await stashes.select(7);

    expect(stashes.content).toBeNull();
  });

  it('has an empty list for a project without stashes', async () => {
    const bridge = createExampleBridge();
    const stashes = new StashesState(bridge);
    const projects = await bridge.listProjects();
    const without = projects.find((candidate) => candidate.stashes === 0)!;

    await stashes.open(without);

    expect(stashes.loaded).toBe(true);
    expect(stashes.list).toEqual([]);
  });

  it('forgets the project when it is closed', async () => {
    const bridge = createExampleBridge();
    const stashes = new StashesState(bridge);
    await stashes.open(await projectWithStashes(bridge));

    stashes.close();

    expect(stashes.project).toBeNull();
  });
});
