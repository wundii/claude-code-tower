import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Bridge, ConversationChange, Entry, Project, Session } from './bridge';
import { EXAMPLE_ANSWER, EXAMPLE_PROJECT_WITH_SESSIONS } from './bridge/example';
import { keptIn } from './kept';
import { LONG_CONVERSATION, SessionsState, TASK_STOP_GRACE_MS } from './sessions.svelte';

const project: Project = {
  path: EXAMPLE_PROJECT_WITH_SESSIONS,
  name: 'claude-code-tower',
  folderMissing: false,
  branch: null,
  stashes: 0,
};

async function loaded(bridge: Bridge = createExampleBridge()) {
  const sessions = new SessionsState(bridge);
  await sessions.load();
  return sessions;
}

describe('SessionsState', () => {
  it('reads the sessions from the core and knows those of a project', async () => {
    const sessions = await loaded();

    expect(sessions.list.length).toBeGreaterThan(3);
    expect(sessions.ofProject(project.path)).toHaveLength(3);
    expect(sessions.selected).toBeNull();
  });

  it('shows the conversation of the selected session', async () => {
    const sessions = await loaded();

    await sessions.select('beispiel-1');

    expect(sessions.selected?.id).toBe('beispiel-1');
    expect(sessions.conversation[0]).toMatchObject({
      kind: 'user',
      text: 'Welche Befehle hat das Makefile?',
    });
  });

  it('knows that the conversation of a picked session is still on its way', async () => {
    let answer: (entries: null) => void = () => {};
    const bridge: Bridge = {
      ...createExampleBridge(),
      loadConversation: () => new Promise((resolve) => (answer = resolve)),
    };
    const sessions = await loaded(bridge);

    const picked = sessions.select('beispiel-1');
    expect(sessions.loadingConversation).toBe(true);

    answer(null);
    await picked;
    expect(sessions.loadingConversation).toBe(false);
  });

  it('holds a long conversation back until its placeholders have been in sight', async () => {
    const long: Entry[] = Array.from({ length: LONG_CONVERSATION + 1 }, (_, index) => ({
      kind: 'user',
      text: `Frage ${index}`,
    }));
    const bridge: Bridge = { ...createExampleBridge(), loadConversation: async () => long };
    const sessions = await loaded(bridge);
    const placeholders: { shown?: () => void } = {};
    sessions.placeholdersShown = () => new Promise((resolve) => (placeholders.shown = resolve));

    const picked = sessions.select('beispiel-1');
    await vi.waitFor(() => expect(placeholders.shown).toBeDefined());
    expect(sessions.loadingConversation).toBe(true);
    expect(sessions.conversation).toEqual([]);

    placeholders.shown?.();
    await picked;
    expect(sessions.loadingConversation).toBe(false);
    expect(sessions.conversation).toHaveLength(LONG_CONVERSATION + 1);
  });

  it('shows a short conversation at once, without waiting for the placeholders', async () => {
    const sessions = await loaded();
    const waited = vi.fn(async () => {});
    sessions.placeholdersShown = waited;

    await sessions.select('beispiel-1');

    expect(waited).not.toHaveBeenCalled();
    expect(sessions.conversation.length).toBeGreaterThan(0);
  });

  it('opens a fresh session, selects it and starts with an empty conversation', async () => {
    const sessions = await loaded();
    const before = sessions.list.length;

    await sessions.open({ kind: 'fresh', project });

    expect(sessions.list).toHaveLength(before + 1);
    expect(sessions.selected?.title).toBeNull();
    expect(sessions.selected?.state).toBe('resting');
    expect(sessions.conversation).toEqual([]);
  });

  it('opens a fresh session under the name the user gave it before', async () => {
    const sessions = await loaded();

    await sessions.open({ kind: 'fresh', project, name: 'Release vorbereiten' });

    expect(sessions.selected?.title).toBe('Release vorbereiten');
  });

  it('opens an earlier session under its title', async () => {
    const bridge = createExampleBridge();
    const sessions = await loaded(bridge);
    const [earlier] = await bridge.listResumableSessions(project.path);

    await sessions.open({ kind: 'resume', project, session: earlier! });

    expect(sessions.selected?.id).toBe(earlier!.sessionId);
    expect(sessions.selected?.title).toBe(earlier!.title);
  });

  it('follows the conversation and the state while a message is answered', async () => {
    const sessions = await loaded();
    await sessions.open({ kind: 'fresh', project });

    await sessions.send('Hallo');

    expect(sessions.conversation).toMatchObject([
      { kind: 'user', text: 'Hallo' },
      { kind: 'assistant', text: EXAMPLE_ANSWER, streaming: false },
    ]);
    expect(sessions.selected?.state).toBe('yourTurn');
    expect(sessions.selected?.title).toBe('Hallo');
  });

  it('replaces the end of the conversation with what changed', async () => {
    let change: (change: ConversationChange) => void = () => {};
    const bridge: Bridge = {
      ...createExampleBridge(),
      onConversationChanged: (listener) => (change = listener),
    };
    const sessions = await loaded(bridge);
    await sessions.select('beispiel-1');
    const length = sessions.conversation.length;

    change({
      sessionId: 'beispiel-1',
      from: length - 1,
      entries: [
        { kind: 'assistant', text: 'neu', streaming: true },
        { kind: 'user', text: 'weiter' },
      ],
    });

    expect(sessions.conversation).toHaveLength(length + 1);
    expect(sessions.conversation[length - 1]).toEqual({
      kind: 'assistant',
      text: 'neu',
      streaming: true,
    });
  });

  it('ignores changes of a conversation that is not shown', async () => {
    let change: (change: ConversationChange) => void = () => {};
    const bridge: Bridge = {
      ...createExampleBridge(),
      onConversationChanged: (listener) => (change = listener),
    };
    const sessions = await loaded(bridge);
    await sessions.select('beispiel-1');
    const before = [...sessions.conversation];

    change({ sessionId: 'beispiel-2', from: 0, entries: [{ kind: 'user', text: 'x' }] });

    expect(sessions.conversation).toEqual(before);
  });

  it('takes over a session the core reports as changed', async () => {
    let report: (session: Session) => void = () => {};
    const bridge: Bridge = {
      ...createExampleBridge(),
      onSessionChanged: (listener) => (report = listener),
    };
    const sessions = await loaded(bridge);
    const first = sessions.list[0]!;

    report({ ...first, state: 'working' });

    expect(sessions.list[0]!.state).toBe('working');
    expect(sessions.list).toHaveLength((await bridge.listSessions()).length);
  });

  it('answers a request for a permission of the selected session', async () => {
    const sessions = await loaded();
    await sessions.select('beispiel-4');

    await sessions.decidePermission('r1', true);

    expect(sessions.conversation.at(-1)).toMatchObject({ kind: 'permission', decision: 'allowed' });
    expect(sessions.selected?.state).toBe('working');
  });

  it("answers Claude's questions with what was picked", async () => {
    const sessions = await loaded();
    await sessions.select('beispiel-5');

    await sessions.answerQuestions('q1', [['Biome'], ['Beim Commit', 'In der CI']]);

    expect(sessions.conversation.at(-1)).toMatchObject({
      kind: 'question',
      answer: { kind: 'given', answers: ['Biome', 'Beim Commit, In der CI'] },
    });
  });

  it('reports an answer that did not reach Claude Code', async () => {
    const failure = { kind: 'notDelivered' };
    const reported: unknown[] = [];
    const bridge: Bridge = {
      ...createExampleBridge(),
      decidePermission: async () => {
        throw failure;
      },
      answerQuestions: async () => {
        throw failure;
      },
    };
    const sessions = new SessionsState(bridge, (error) => reported.push(error));
    await sessions.load();
    await sessions.select('beispiel-4');

    await sessions.decidePermission('r1', true);
    await sessions.answerQuestions('q1', [['x']]);

    expect(reported).toEqual([failure, failure]);
  });

  it('follows a session that goes on under a new id after /clear, in its place', async () => {
    const sessions = await loaded();
    await sessions.select('beispiel-1');
    const place = sessions.list.findIndex((session) => session.id === 'beispiel-1');
    sessions.draft = 'Danach weiter';

    await sessions.send('/clear');

    expect(sessions.list[place]?.id).toBe('beispiel-1-neu');
    expect(sessions.list.some((session) => session.id === 'beispiel-1')).toBe(false);
    expect(sessions.selectedId).toBe('beispiel-1-neu');
    expect(sessions.conversation).toEqual([]);
    expect(sessions.draft).toBe('Danach weiter');
  });

  it('asks for the name of the session /clear began anew and gives it that name', async () => {
    const bridge = createExampleBridge();
    const renamed: [string, string][] = [];
    const rename = bridge.renameSession.bind(bridge);
    bridge.renameSession = async (id, name) => {
      renamed.push([id, name]);
      return rename(id, name);
    };
    const sessions = new SessionsState(bridge, () => {});
    await sessions.load();
    await sessions.select('beispiel-1');

    await sessions.send('/clear');
    expect(sessions.namingId).toBe('beispiel-1-neu');

    await sessions.nameCleared('Neuer Anlauf');
    expect(sessions.namingId).toBeNull();
    expect(renamed).toEqual([['beispiel-1-neu', 'Neuer Anlauf']]);
  });

  it('closes a session that is not at work right away', async () => {
    const sessions = await loaded();
    await sessions.select('beispiel-1');

    await sessions.close('beispiel-1');

    expect(sessions.list.some((session) => session.id === 'beispiel-1')).toBe(false);
    expect(sessions.selectedId).toBeNull();
    expect(sessions.conversation).toEqual([]);
    expect(sessions.closingId).toBeNull();
  });

  it('asks before it closes a session Claude is working in', async () => {
    const sessions = await loaded();

    await sessions.close('beispiel-2');

    expect(sessions.closingId).toBe('beispiel-2');
    expect(sessions.list.some((session) => session.id === 'beispiel-2')).toBe(true);

    await sessions.confirmClose();

    expect(sessions.closingId).toBeNull();
    expect(sessions.list.some((session) => session.id === 'beispiel-2')).toBe(false);
  });

  it('keeps the session if the user does not want to close it after all', async () => {
    const sessions = await loaded();
    await sessions.close('beispiel-2');

    sessions.cancelClose();
    await sessions.confirmClose();

    expect(sessions.list.some((session) => session.id === 'beispiel-2')).toBe(true);
  });

  it('asks before Tower quits while sessions are at work, and quits on confirmation', async () => {
    let request: (atWork: number) => void = () => {};
    let quits = 0;
    const bridge: Bridge = {
      ...createExampleBridge(),
      onQuitRequested: (listener) => (request = listener),
      quit: async () => {
        quits += 1;
      },
    };
    const sessions = await loaded(bridge);

    request(2);
    expect(sessions.quitRequest).toBe(2);

    sessions.cancelQuit();
    expect(sessions.quitRequest).toBeNull();
    expect(quits).toBe(0);

    request(2);
    await sessions.confirmQuit();
    expect(quits).toBe(1);
  });

  it('hands a command of Tower to the core by its name', async () => {
    const run: string[] = [];
    const bridge: Bridge = {
      ...createExampleBridge(),
      runTowerCommand: async (name) => {
        run.push(name);
        return 'done';
      },
    };
    const sessions = await loaded(bridge);
    await sessions.select('beispiel-1');
    await sessions.loadCommands();
    const account = sessions.commands.find((command) => command.tower)!;

    await sessions.runTowerCommand(account);

    expect(run).toEqual(['claude:account']);
  });

  it('shows the game when the core says so', async () => {
    const shown = vi.fn();
    const sessions = new SessionsState(createExampleBridge(), undefined, undefined, shown);
    await sessions.load();
    await sessions.select('beispiel-1');
    await sessions.loadCommands();
    const game = sessions.commands.find((command) => command.name === 'tower:game')!;

    await sessions.runTowerCommand(game);

    expect(shown).toHaveBeenCalledOnce();
  });

  it('sends nothing without a selected session or without text', async () => {
    let sent = 0;
    const bridge: Bridge = {
      ...createExampleBridge(),
      sendMessage: async () => {
        sent += 1;
      },
    };
    const sessions = await loaded(bridge);

    await sessions.send('Hallo');
    await sessions.select('beispiel-1');
    await sessions.send('   ');

    expect(sent).toBe(0);
  });

  it('knows the commands of a session as soon as it is selected', async () => {
    const sessions = await loaded();

    await sessions.select('beispiel-1');

    expect(sessions.commands.map((command) => command.name)).toContain('model');
  });

  it('reads the commands and skills of the selected session', async () => {
    const sessions = await loaded();
    await sessions.select('beispiel-1');

    await sessions.loadCommands();

    expect(sessions.commands.map((command) => command.name)).toContain('review-pr');
  });

  it('has the unsent texts back after a restart, and forgets one that was sent', async () => {
    const items: Record<string, string> = {};
    const kept = keptIn({
      getItem: (name) => items[name] ?? null,
      setItem: (name, value) => {
        items[name] = value;
      },
    });
    const before = new SessionsState(createExampleBridge(), () => {}, kept);
    await before.load();
    await before.select('beispiel-1');
    before.draft = 'Noch nicht fertig';
    await before.select('beispiel-3');
    before.draft = 'Wird gleich geleert';
    before.draft = '';

    const after = new SessionsState(createExampleBridge(), () => {}, kept);
    await after.load();
    await after.select('beispiel-1');
    const first = after.draft;
    await after.select('beispiel-3');

    expect(first).toBe('Noch nicht fertig');
    expect(after.draft).toBe('');
  });

  it('starts without unsent texts if what was kept is broken', async () => {
    const kept = { read: () => '[1, "x"', write: () => {} };
    const sessions = new SessionsState(createExampleBridge(), () => {}, kept);
    await sessions.load();
    await sessions.select('beispiel-1');

    expect(sessions.draft).toBe('');
  });

  it('shows the name the user gives a session', async () => {
    const sessions = await loaded();

    await sessions.rename('beispiel-1', 'Mein Name');

    expect(sessions.list.find((session) => session.id === 'beispiel-1')?.title).toBe('Mein Name');
  });

  it('lists a session the user pins where the core puts it', async () => {
    const sessions = await loaded();
    const before = sessions.ofProject(project.path).map((session) => session.id);
    const last = before.at(-1)!;

    await sessions.pin(last, true);

    const pinned = sessions.ofProject(project.path);
    expect(pinned.find((session) => session.id === last)?.pinned).toBe(true);
    // The example has one pinned session already; the new one stands behind it.
    expect(pinned.map((session) => session.id)).toEqual([before[0], last, before[1]]);

    await sessions.pin(last, false);

    expect(sessions.ofProject(project.path).map((session) => session.id)).toEqual(before);
  });

  it('does not count a muted session among those that ask for attention', async () => {
    const sessions = await loaded();
    const asking = sessions.list.find((session) => session.state === 'needsYou')!;
    const before = sessions.asking('needsYou');

    await sessions.mute(asking.id, true);

    expect(sessions.list.find((session) => session.id === asking.id)?.muted).toBe(true);
    expect(sessions.asking('needsYou')).toBe(before - 1);

    await sessions.mute(asking.id, false);

    expect(sessions.asking('needsYou')).toBe(before);
  });

  it('reports a session that could not be pinned or muted', async () => {
    const errors: unknown[] = [];
    const sessions = new SessionsState(createExampleBridge(), (error) => errors.push(error));

    await sessions.pin('nobody', true);
    await sessions.mute('nobody', true);

    expect(errors).toEqual([{ kind: 'unknownSession' }, { kind: 'unknownSession' }]);
  });
});

describe('SessionsState, work beside the turn', () => {
  it('asks the core to stop one piece of work of the selected session', async () => {
    const asked: string[][] = [];
    const bridge: Bridge = {
      ...createExampleBridge(),
      stopTask: async (sessionId, taskId) => {
        asked.push([sessionId, taskId]);
      },
    };
    const sessions = await loaded(bridge);

    await sessions.stopTask('b1');
    await sessions.select('beispiel-2');
    await sessions.stopTask('b1');

    expect(asked).toEqual([['beispiel-2', 'b1']]);
  });

  it('takes work off that Claude Code does not say ended in time', async () => {
    const forgotten: string[][] = [];
    const bridge: Bridge = {
      ...createExampleBridge(),
      stopTask: async () => {},
      forgetTask: async (sessionId, taskId) => {
        forgotten.push([sessionId, taskId]);
      },
    };
    const sessions = await loaded(bridge);
    await sessions.select('beispiel-2');
    vi.useFakeTimers();

    try {
      await sessions.stopTask('b1');
      vi.advanceTimersByTime(TASK_STOP_GRACE_MS - 1);
      expect(forgotten).toEqual([]);
      vi.advanceTimersByTime(1);
    } finally {
      vi.useRealTimers();
    }

    expect(forgotten).toEqual([['beispiel-2', 'b1']]);
  });

  it('leaves work alone that ended when it was stopped', async () => {
    const forgotten: string[] = [];
    const bridge: Bridge = {
      ...createExampleBridge(),
      forgetTask: async (_sessionId, taskId) => {
        forgotten.push(taskId);
      },
    };
    const sessions = await loaded(bridge);
    await sessions.select('beispiel-2');
    vi.useFakeTimers();

    try {
      await sessions.stopTask('b1');
      vi.advanceTimersByTime(TASK_STOP_GRACE_MS);
    } finally {
      vi.useRealTimers();
    }

    expect(forgotten).toEqual([]);
  });

  it('reports work that could not be stopped', async () => {
    const failure = { kind: 'notDelivered' };
    const errors: unknown[] = [];
    const bridge: Bridge = {
      ...createExampleBridge(),
      stopTask: async () => {
        throw failure;
      },
    };
    const sessions = new SessionsState(bridge, (error) => errors.push(error));
    await sessions.load();
    await sessions.select('beispiel-2');

    await sessions.stopTask('b1');

    expect(errors).toEqual([failure]);
  });
});

describe('SessionsState, permission mode', () => {
  it('shows the permission mode the selected session was changed to', async () => {
    const sessions = await loaded();
    await sessions.select('beispiel-1');

    await sessions.setPermissionMode('plan');
    expect(sessions.selected?.details.permissionMode).toBe('plan');

    await sessions.nextPermissionMode();
    expect(sessions.selected?.details.permissionMode).toBe('auto');
  });

  it('changes no permission mode without a selected session', async () => {
    const asked: string[] = [];
    const bridge: Bridge = {
      ...createExampleBridge(),
      setPermissionMode: async (sessionId) => {
        asked.push(sessionId);
        throw { kind: 'unknownSession' };
      },
      nextPermissionMode: async (sessionId) => {
        asked.push(sessionId);
        throw { kind: 'unknownSession' };
      },
    };
    const sessions = await loaded(bridge);

    await sessions.setPermissionMode('plan');
    await sessions.nextPermissionMode();

    expect(asked).toEqual([]);
  });

  it('reports a permission mode that could not be changed', async () => {
    const failure = { kind: 'inTerminal' };
    const errors: unknown[] = [];
    const bridge: Bridge = {
      ...createExampleBridge(),
      setPermissionMode: async () => {
        throw failure;
      },
      nextPermissionMode: async () => {
        throw failure;
      },
    };
    const sessions = new SessionsState(bridge, (error) => errors.push(error));
    await sessions.load();
    await sessions.select('beispiel-1');

    await sessions.setPermissionMode('plan');
    await sessions.nextPermissionMode();

    expect(errors).toEqual([failure, failure]);
  });
});
