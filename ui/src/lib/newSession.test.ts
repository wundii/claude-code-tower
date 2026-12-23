import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Bridge, Project, ResumableSession } from './bridge';
import { EXAMPLE_PROJECT_WITH_SESSIONS } from './bridge/example';
import { KEEPS_NOTHING, type Kept } from './kept';
import { NewSessionState } from './newSession.svelte';
import { UsageState } from './usage.svelte';

const project: Project = {
  path: EXAMPLE_PROJECT_WITH_SESSIONS,
  name: 'claude-code-tower',
  folderMissing: false,
  branch: null,
  stashes: 0,
};
const other: Project = {
  path: '/elsewhere',
  name: 'elsewhere',
  folderMissing: false,
  branch: null,
  stashes: 0,
};

describe('NewSessionState', () => {
  it('is closed at first', () => {
    const dialog = new NewSessionState(createExampleBridge(), vi.fn());

    expect(dialog.project).toBeNull();
  });

  it('opens at once and then shows the earlier sessions of the project', async () => {
    const dialog = new NewSessionState(createExampleBridge(), vi.fn());

    const opened = dialog.open(project);
    expect(dialog.project).toEqual(project);
    expect(dialog.loading).toBe(true);

    await opened;
    expect(dialog.loading).toBe(false);
    expect(dialog.sessions.length).toBeGreaterThan(1);
  });

  it('still offers a fresh start if the earlier sessions cannot be found', async () => {
    const failing: Bridge = {
      ...createExampleBridge(),
      listResumableSessions: async () => {
        throw new Error('boom');
      },
    };
    const dialog = new NewSessionState(failing, vi.fn());

    await dialog.open(project);

    expect(dialog.project).toEqual(project);
    expect(dialog.sessions).toEqual([]);
    expect(dialog.loading).toBe(false);
  });

  it('ignores sessions that arrive after the dialog was opened for another project', async () => {
    let finishFirst: (sessions: ResumableSession[]) => void = () => {};
    const slow: Bridge = {
      ...createExampleBridge(),
      listResumableSessions: (path) =>
        path === project.path
          ? new Promise((resolve) => (finishFirst = resolve))
          : Promise.resolve([]),
    };
    const dialog = new NewSessionState(slow, vi.fn());

    const first = dialog.open(project);
    await dialog.open(other);
    finishFirst(await createExampleBridge().listResumableSessions(project.path));
    await first;

    expect(dialog.project).toEqual(other);
    expect(dialog.sessions).toEqual([]);
  });

  it('closes and reports a fresh start', async () => {
    const onChoose = vi.fn();
    const dialog = new NewSessionState(createExampleBridge(), onChoose);
    await dialog.open(project);

    dialog.startFresh();

    expect(dialog.project).toBeNull();
    expect(onChoose).toHaveBeenCalledWith({ kind: 'fresh', project, model: 'fable' });
  });

  it('closes and reports the session to take up', async () => {
    const onChoose = vi.fn();
    const dialog = new NewSessionState(createExampleBridge(), onChoose);
    await dialog.open(project);
    const session = dialog.sessions.find((candidate) => !candidate.runningOutside)!;

    dialog.resume(session);

    expect(dialog.project).toBeNull();
    expect(onChoose).toHaveBeenCalledWith({ kind: 'resume', project, session });
  });

  it('does not take up a session that runs outside Tower', async () => {
    const onChoose = vi.fn();
    const dialog = new NewSessionState(createExampleBridge(), onChoose);
    await dialog.open(project);
    const session = dialog.sessions.find((candidate) => candidate.runningOutside)!;

    dialog.resume(session);

    expect(dialog.project).toEqual(project);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('starts a fresh session with the chosen model, the next one with the default again', async () => {
    const all: Record<string, string> = {};
    const kept: Kept = {
      read: (name) => all[name] ?? null,
      write: (name, value) => {
        all[name] = value;
      },
    };
    const onChoose = vi.fn();
    const dialog = new NewSessionState(createExampleBridge(), onChoose, kept);
    expect(dialog.model).toBe('fable');

    await dialog.open(project);
    dialog.pickModel('opus');
    dialog.startFresh();

    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ model: 'opus' }));
    await dialog.open(project);
    expect(dialog.model).toBe('fable');
    expect(new NewSessionState(createExampleBridge(), vi.fn(), kept).model).toBe('fable');
  });

  it('starts new sessions with the model set as default and keeps it', async () => {
    const all: Record<string, string> = {};
    const kept: Kept = {
      read: (name) => all[name] ?? null,
      write: (name, value) => {
        all[name] = value;
      },
    };
    const onChoose = vi.fn();
    const dialog = new NewSessionState(createExampleBridge(), onChoose, kept);

    dialog.setDefaultModel('sonnet');
    dialog.setDefaultModel('no such model');
    await dialog.open(project);
    dialog.startFresh();

    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ model: 'sonnet' }));
    expect(new NewSessionState(createExampleBridge(), vi.fn(), kept).defaultModel).toBe('sonnet');
  });

  it('does not offer a model whose weekly limit is used up and starts with the next', async () => {
    const bridge = createExampleBridge();
    const usage = new UsageState(bridge);
    const onChoose = vi.fn();
    const dialog = new NewSessionState(bridge, onChoose, KEEPS_NOTHING, usage);
    await dialog.open(project);
    // The dialog asked for the usage when it opened; its answer is in before ours.
    await new Promise((resolve) => setTimeout(resolve, 10));
    const now = Date.now() / 1000;
    const until = Math.round(now + 3600);
    usage.accounts = [
      {
        account: dialog.accountName,
        fiveHour: null,
        sevenDay: null,
        models: [
          { model: 'fable', limit: { usedPercent: 100, resetsAtSeconds: until } },
          { model: 'opus', limit: { usedPercent: 100, resetsAtSeconds: Math.round(now - 60) } },
        ],
      },
    ];

    expect(dialog.blockedUntil('fable')).toBe(until);
    expect(dialog.blockedUntil('opus')).toBeNull();
    expect(dialog.startModel).toBe('opus');
    dialog.pickModel('fable');
    expect(dialog.model).toBe('fable');
    dialog.startFresh();

    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ model: 'opus' }));
  });
});
