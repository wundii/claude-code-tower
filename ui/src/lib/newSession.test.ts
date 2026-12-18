import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Bridge, Project, ResumableSession } from './bridge';
import { EXAMPLE_PROJECT_WITH_SESSIONS } from './bridge/example';
import type { Kept } from './kept';
import { NewSessionState } from './newSession.svelte';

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
    expect(onChoose).toHaveBeenCalledWith({ kind: 'fresh', project });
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

  it('starts a fresh session with the chosen model and keeps the choice', async () => {
    const all: Record<string, string> = {};
    const kept: Kept = {
      read: (name) => all[name] ?? null,
      write: (name, value) => {
        all[name] = value;
      },
    };
    const onChoose = vi.fn();
    const dialog = new NewSessionState(createExampleBridge(), onChoose, kept);
    expect(dialog.model).toBe('');

    await dialog.open(project);
    dialog.pickModel('opus');
    dialog.startFresh();

    expect(onChoose).toHaveBeenCalledWith({
      kind: 'fresh',
      project,
      account: undefined,
      model: 'opus',
    });
    expect(new NewSessionState(createExampleBridge(), vi.fn(), kept).model).toBe('opus');
  });

  it('leaves the model to Claude Code by default and forgets one it does not know', async () => {
    const onChoose = vi.fn();
    const kept: Kept = { read: () => 'gpt', write: () => {} };
    const dialog = new NewSessionState(createExampleBridge(), onChoose, kept);
    expect(dialog.model).toBe('');

    await dialog.open(project);
    dialog.startFresh();

    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ model: undefined }));
  });
});
