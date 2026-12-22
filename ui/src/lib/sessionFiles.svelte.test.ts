import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge, type Session } from './bridge';
import { SessionFilesState } from './sessionFiles.svelte';

const README = '/home/beispiel/Projekte/claude-code-tower/README.md';
const PROJECT = '/home/beispiel/Projekte/claude-code-tower';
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
  it('shows the files of the session with the first one it changed selected', async () => {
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
    expect(files.selectedPath).toBe(README);
    await files.select(MAKEFILE);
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

  it('drops a file that is gone when it reads the files again', async () => {
    const bridge = createExampleBridge();
    const files = await opened(bridge);
    await files.choose('changed');
    const before = await bridge.loadSessionFiles('beispiel-1');
    vi.spyOn(bridge, 'loadSessionFiles').mockResolvedValue({
      ...before!,
      files: before!.files.filter((file) => file.path !== README),
    });

    await files.refresh();

    expect(files.listed.map((file) => file.path)).not.toContain(README);
    expect(files.selected?.shownPath).toBe('docker-compose.yml');
  });

  it('keeps the selected file and its diff while it reads the files again', async () => {
    const files = await opened(createExampleBridge());
    await files.pick(README);
    const diff = files.diff;

    const reading = files.refresh();
    expect(files.diff).toBe(diff);
    await reading;

    expect(files.selectedPath).toBe(README);
    expect(files.diff?.diff).toBe(diff?.diff);
  });

  it('compares with the start of the branch only under its filter', async () => {
    const bridge = createExampleBridge();
    const load = vi.spyOn(bridge, 'loadFileDiff');
    const files = await opened(bridge);

    await files.choose('branch');
    expect(load).toHaveBeenLastCalledWith('beispiel-1', README, true);
    await files.choose('uncommitted');

    expect(load).toHaveBeenLastCalledWith('beispiel-1', README, false);
  });

  it('lists a file that is shown from elsewhere', async () => {
    const files = await opened(createExampleBridge());

    await files.reveal(MAKEFILE);

    expect(files.filter).toBe('read');
    expect(files.selectedPath).toBe(MAKEFILE);
  });

  it('starts with what is not committed, and with what the session changed if all is', async () => {
    const bridge = createExampleBridge();
    expect((await opened(bridge)).filter).toBe('uncommitted');

    const before = await bridge.loadSessionFiles('beispiel-1');
    const files = before!.files.map((file) => ({ ...file, git: 'unchanged' as const }));
    vi.spyOn(bridge, 'loadSessionFiles').mockResolvedValue({ ...before!, files });

    expect((await opened(bridge)).filter).toBe('changed');
  });

  it('has no filter for a branch without a start', async () => {
    const bridge = createExampleBridge();
    const files = await opened(bridge);
    await files.choose('branch');
    const before = await bridge.loadSessionFiles('beispiel-1');
    vi.spyOn(bridge, 'loadSessionFiles').mockResolvedValue({ ...before!, branchStart: null });

    await files.refresh();

    expect(files.filter).toBe('uncommitted');
    expect(files.sinceBranch).toBe(false);
  });

  it('forgets the session when it is closed', async () => {
    const files = await opened(createExampleBridge());

    files.close();

    expect(files.sessionId).toBeNull();
  });

  it('drops a diff that arrives after the dialog was closed', async () => {
    const files = await opened(createExampleBridge());

    const selecting = files.select(MAKEFILE);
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

  it('keeps the file when the project is listed, and opens the way to it', async () => {
    const files = await opened(createExampleBridge());
    await files.choose('uncommitted');
    await files.pick(`${PROJECT}/docs/befehle.md`);

    await files.choose('project');

    expect(files.selectedPath).toBe(`${PROJECT}/docs/befehle.md`);
    expect(files.tree.isOpen('docs')).toBe(true);
    expect(files.tree.isOpen('assets')).toBe(false);
    expect(files.content.view?.kind).toBe('text');
    expect(files.differs).toBe(true);
    expect(files.showDiff).toBe(false);
  });

  it('takes no file into the project that only came first in the list', async () => {
    const files = await opened(createExampleBridge());
    await files.choose('uncommitted');
    expect(files.selectedPath).not.toBeNull();

    await files.choose('project');

    expect(files.selectedPath).toBeNull();
    expect(files.content.path).toBeNull();
    expect(files.tree.isOpen('docs')).toBe(false);
    expect(files.tree.isOpen('ui')).toBe(false);
  });

  it('selects nothing in the project for a file that is gone', async () => {
    const files = await opened(createExampleBridge());
    await files.pick(`${PROJECT}/notizen.txt`);

    await files.choose('project');

    expect(files.selectedPath).toBeNull();
    expect(files.content.path).toBeNull();
  });

  it('shows how a file differs when it goes back from the project to another filter', async () => {
    const files = await opened(createExampleBridge());
    await files.choose('read');
    await files.choose('project');
    await files.pickInProject('Cargo.toml');
    await files.pickInProject('Makefile');
    expect(files.diff).toBeUndefined();

    await files.choose('read');

    expect(files.selectedPath).toBe(MAKEFILE);
    expect(files.diff?.compared).toBe(true);
  });

  it('opens a file of the project at a line, as its source', async () => {
    const files = await opened(createExampleBridge());

    await files.openInProject('docs/adr/0001-kern-und-oberflaeche.md', 7);

    expect(files.filter).toBe('project');
    expect(files.tree.isOpen('docs/adr')).toBe(true);
    expect(files.content.place).toEqual({ from: 7, lines: [] });
    expect(files.content.asSource).toBe(true);
  });

  it('reads the tree again and leaves closed what the user closed', async () => {
    const bridge = createExampleBridge();
    const files = await opened(bridge);
    await files.openInProject('docs/befehle.md');
    await files.toggleFolder('docs');
    const load = vi.spyOn(bridge, 'loadProjectTree');

    await files.refresh();

    expect(load).toHaveBeenCalledOnce();
    expect(files.tree.isOpen('docs')).toBe(false);
    expect(files.selectedPath).toBe(`${PROJECT}/docs/befehle.md`);
  });

  it('lists the ignored files of the project on request', async () => {
    const files = await opened(createExampleBridge());
    await files.choose('project');
    expect(files.tree.entryOf('target')).toBeNull();

    await files.toggleIgnored();

    expect(files.tree.entryOf('target')?.git).toBe('ignored');
  });

  it('shows what a file of the list holds once asked, also for the next one picked', async () => {
    const files = await opened(createExampleBridge());
    await files.pick(`${PROJECT}/docs/befehle.md`);
    expect(files.content.path).toBeNull();

    await files.toggleContent(true);
    expect(files.content.path).toBe(`${PROJECT}/docs/befehle.md`);
    expect(files.content.view?.kind).toBe('text');

    await files.pick(MAKEFILE);
    expect(files.content.path).toBe(MAKEFILE);
  });

  it('reads no content while the list shows how files differ', async () => {
    const files = await opened(createExampleBridge());
    await files.toggleContent(true);
    await files.toggleContent(false);
    const before = files.content.path;

    await files.pick(README);

    expect(files.showContent).toBe(false);
    expect(files.content.path).toBe(before);
    expect(files.diff).not.toBeUndefined();
  });

  it('lets the core watch the open folders of the project tree while it is seen', async () => {
    const bridge = createExampleBridge();
    const watchProjectFolders = vi.spyOn(bridge, 'watchProjectFolders');
    const files = await opened(bridge);

    files.watch(true);
    await files.choose('project');
    files.watch(true);
    await files.toggleFolder('docs');
    files.watch(true);
    files.watch(true);
    files.watch(false);

    expect(watchProjectFolders.mock.calls).toEqual([
      ['beispiel-1', [...files.tree.openFolders].filter((folder) => folder !== 'docs')],
      ['beispiel-1', [...files.tree.openFolders]],
      [null, []],
    ]);
    expect(files.tree.openFolders).toContain('docs');
  });

  it('lets the core watch nothing under another filter', async () => {
    const bridge = createExampleBridge();
    const watchProjectFolders = vi.spyOn(bridge, 'watchProjectFolders');
    const files = await opened(bridge);

    files.watch(true);

    expect(files.filter).not.toBe('project');
    expect(watchProjectFolders).not.toHaveBeenCalled();
  });
});
