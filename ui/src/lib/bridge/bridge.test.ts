import { describe, expect, it } from 'vitest';
import { createBridge, createExampleBridge } from '.';
import { EXAMPLE_NEW_FOLDER } from './example';

describe('bridge outside the Tauri window', () => {
  it('answers with the example data generated from the core', async () => {
    const shell = await createBridge().loadAppShell();

    expect(shell.locale).toBe('de');
    expect(shell.texts['app.name']).toBe('Tower');
    expect(shell.theme.id).toBe('default');
  });

  it('has example projects, one of them with a missing folder', async () => {
    const projects = await createBridge().listProjects();

    expect(projects.length).toBeGreaterThan(1);
    expect(projects.some((project) => project.folderMissing)).toBe(true);
  });
});

describe('example bridge', () => {
  it('can start without projects', async () => {
    const bridge = createExampleBridge({ empty: true });

    expect(await bridge.listProjects()).toEqual([]);
  });

  it('keeps an added project and names it after its folder', async () => {
    const bridge = createExampleBridge({ empty: true });

    const project = await bridge.addProject(EXAMPLE_NEW_FOLDER);

    expect(project.name).toBe('neues-projekt');
    expect(await bridge.listProjects()).toEqual([project]);
  });

  it('adds the same folder only once', async () => {
    const bridge = createExampleBridge({ empty: true });

    await bridge.addProject(EXAMPLE_NEW_FOLDER);
    await bridge.addProject(EXAMPLE_NEW_FOLDER);

    expect(await bridge.listProjects()).toHaveLength(1);
  });

  it('forgets a removed project', async () => {
    const bridge = createExampleBridge({ empty: true });
    await bridge.addProject(EXAMPLE_NEW_FOLDER);

    await bridge.removeProject(EXAMPLE_NEW_FOLDER);

    expect(await bridge.listProjects()).toEqual([]);
  });

  it('rejects a path that is not a folder like the core does', async () => {
    const bridge = createExampleBridge();

    await expect(bridge.addProject('nothing')).rejects.toEqual({
      kind: 'notAFolder',
      path: 'nothing',
    });
  });
});

describe('example bridge, work beside the turn', () => {
  it('ends work in the background that is stopped and tells the listeners', async () => {
    const bridge = createExampleBridge();
    const heard: number[] = [];
    bridge.onSessionChanged((session) => heard.push(session.background.length));

    await bridge.stopTask('beispiel-2', 'b1');
    await bridge.stopTask('beispiel-2', 'b1');

    expect(heard).toEqual([0]);
  });

  it('ends a subagent that is stopped at the call that started it', async () => {
    const bridge = createExampleBridge();
    const changes: unknown[] = [];
    bridge.onConversationChanged((change) => changes.push(...change.entries));

    await bridge.stopTask('beispiel-2', 'a8');

    expect(changes[0]).toMatchObject({
      kind: 'tool',
      name: 'Agent',
      task: null,
      outcome: 'failed',
    });
    const after = await bridge.loadConversation('beispiel-2');
    expect(after?.some((entry) => entry.kind === 'tool' && entry.task !== null)).toBe(false);
  });

  it('rejects stopping work of a session it does not have', async () => {
    await expect(createExampleBridge().stopTask('nobody', 'b1')).rejects.toEqual({
      kind: 'unknownSession',
    });
  });
});

describe('example bridge, permission mode', () => {
  it('names the permission modes a session can change to', async () => {
    const shell = await createExampleBridge().loadAppShell();

    expect(shell.permissionModes).toEqual(['default', 'acceptEdits', 'plan', 'auto']);
  });

  it('puts a session into the given permission mode and tells the listeners', async () => {
    const bridge = createExampleBridge();
    const heard: unknown[] = [];
    bridge.onSessionChanged((session) => heard.push(session.details.permissionMode));

    const changed = await bridge.setPermissionMode('beispiel-1', 'plan');

    expect(changed.details.permissionMode).toBe('plan');
    expect(heard).toEqual(['plan']);
  });

  it('goes through the offered modes in a circle, from the first if none is known', async () => {
    const bridge = createExampleBridge();
    const fresh = await bridge.startFreshSession('/home/beispiel/Projekte/neues-projekt', null);
    const seen: unknown[] = [];

    for (let step = 0; step < 5; step += 1) {
      seen.push((await bridge.nextPermissionMode(fresh.id)).details.permissionMode);
    }

    expect(seen).toEqual(['default', 'acceptEdits', 'plan', 'auto', 'default']);
  });

  it('rejects a change of the mode of a session it does not have', async () => {
    const bridge = createExampleBridge();

    await expect(bridge.setPermissionMode('nobody', 'plan')).rejects.toEqual({
      kind: 'unknownSession',
    });
    await expect(bridge.nextPermissionMode('nobody')).rejects.toEqual({ kind: 'unknownSession' });
  });
});

describe('example bridge, asked for the usage as it is now', () => {
  it('answers with the fixed values of the account', async () => {
    const bridge = createExampleBridge();

    const usage = await bridge.refreshUsage('main');

    expect([usage]).toEqual(await bridge.loadUsage());
  });

  it('gives an account without values of its own those of the first one', async () => {
    const bridge = createExampleBridge();
    await bridge.addAccount('arbeit', '/home/beispiel/.claude-arbeit');

    const usage = await bridge.refreshUsage('arbeit');

    expect(usage.account).toBe('arbeit');
    expect(usage.fiveHour).not.toBeNull();
  });

  it('knows no usage of an account that is not there', async () => {
    const bridge = createExampleBridge();

    await expect(bridge.refreshUsage('weg')).rejects.toEqual({ kind: 'unknownAccount' });
  });
});
