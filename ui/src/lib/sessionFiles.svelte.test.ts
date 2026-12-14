import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge, type Session } from './bridge';
import { SessionFilesState } from './sessionFiles.svelte';

const README = '/home/beispiel/Projekte/claude-code-tower/README.md';
const MAKEFILE = '/home/beispiel/Projekte/claude-code-tower/Makefile';

async function sessionNamed(bridge: Bridge, id: string): Promise<Session> {
  const sessions = await bridge.listSessions();
  const session = sessions.find((candidate) => candidate.id === id);
  if (!session) throw new Error(`the example has no session ${id}`);

  return session;
}

async function opened(bridge: Bridge, id = 'beispiel-1', reportError = () => {}) {
  const files = new SessionFilesState(bridge, reportError);
  await files.open(await sessionNamed(bridge, id), 'Makefile');

  return files;
}

describe('SessionFilesState', () => {
  it('shows the files of the session with the first one selected', async () => {
    const files = await opened(createExampleBridge());

    expect(files.loaded).toBe(true);
    expect(files.list.map((file) => file.shownPath)).toEqual([
      'Makefile',
      'README.md',
      'docker-compose.yml',
      'docs/befehle.md',
      'notizen.txt',
      'target/build.log',
      'CHANGELOG.md',
      'assets/skizze.svg',
      'ui/src/lib/ProjectList.test.ts',
    ]);
    expect(files.selectedPath).toBe(MAKEFILE);
    expect(files.diff).toEqual({
      diff: '',
      language: 'makefile',
      image: null,
      // The example knows the file only from Git; with a diff from Git that does not matter.
      missing: expect.any(Boolean),
      shortened: false,
      compared: true,
      edits: [],
    });
  });

  it('shows how another file differs when it is selected', async () => {
    const files = await opened(createExampleBridge());

    await files.select(README);

    expect(files.selected?.shownPath).toBe('README.md');
    expect(files.diff?.diff).toContain('docs/befehle.md');
  });

  it('has an empty list for a session that touched nothing', async () => {
    const files = await opened(createExampleBridge(), 'beispiel-3');

    expect(files.loaded).toBe(true);
    expect(files.list).toEqual([]);
    expect(files.selectedPath).toBeNull();
  });

  it('says that the session is at work', async () => {
    const files = await opened(createExampleBridge(), 'beispiel-2');

    expect(files.atWork).toBe(true);
  });

  it('asks before it discards and does nothing when the user says no', async () => {
    const bridge = createExampleBridge();
    const discard = vi.spyOn(bridge, 'discardFileChange');
    const files = await opened(bridge);
    await files.select(README);

    files.askDiscard(files.selected!);
    expect(files.asking?.path).toBe(README);
    files.cancelDiscard();

    expect(files.asking).toBeNull();
    expect(discard).not.toHaveBeenCalled();
  });

  it('discards the change when the user says yes and reads the files again', async () => {
    const bridge = createExampleBridge();
    const files = await opened(bridge);
    await files.select(README);
    files.askDiscard(files.selected!);

    await files.confirmDiscard();

    expect(files.asking).toBeNull();
    expect(files.selectedPath).toBe(README);
    expect(files.selected?.git).toBe('unchanged');
    expect(files.selected?.discardable).toBe(false);
    expect(files.diff).toEqual({
      diff: '',
      language: 'markdown',
      image: null,
      missing: expect.any(Boolean),
      shortened: false,
      compared: true,
      edits: [],
    });
  });

  it('reports when the change could not be discarded', async () => {
    const bridge = createExampleBridge();
    const reportError = vi.fn();
    const files = await opened(bridge, 'beispiel-2', reportError);
    await files.select(README);
    files.askDiscard(files.selected!);

    await files.confirmDiscard();

    expect(reportError).toHaveBeenCalledOnce();
    expect(files.selected?.git).toBe('modified');
  });

  it('reads the files again when its session stops working', async () => {
    const bridge = createExampleBridge();
    const files = await opened(bridge, 'beispiel-2');
    await bridge.stopTurn('beispiel-2');

    await files.sessionChanged(await sessionNamed(bridge, 'beispiel-2'));

    expect(files.atWork).toBe(false);
  });

  it('does not read again for another session or an unchanged state', async () => {
    const bridge = createExampleBridge();
    const files = await opened(bridge);
    const load = vi.spyOn(bridge, 'loadSessionFiles');

    await files.sessionChanged(await sessionNamed(bridge, 'beispiel-1'));
    await files.sessionChanged(await sessionNamed(bridge, 'beispiel-2'));

    expect(load).not.toHaveBeenCalled();
  });

  it('forgets the session when it is closed', async () => {
    const files = await opened(createExampleBridge());

    files.close();

    expect(files.sessionId).toBeNull();
  });

  it('drops a diff that arrives after the dialog was closed', async () => {
    const files = await opened(createExampleBridge());

    const selecting = files.select(README);
    files.close();
    await selecting;

    expect(files.diff).toBeUndefined();
  });

  it('leaves out the files Git ignores until they are asked for', async () => {
    const files = await opened(createExampleBridge());

    expect(files.ignoredCount).toBe(1);
    expect(files.shown.map((file) => file.shownPath)).not.toContain('target/build.log');

    files.showIgnored = true;

    expect(files.shown.map((file) => file.shownPath)).toContain('target/build.log');
  });
});
