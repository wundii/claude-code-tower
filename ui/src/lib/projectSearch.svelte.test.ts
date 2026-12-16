import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { ProjectSearchState } from './projectSearch.svelte';
import { SessionFilesState } from './sessionFiles.svelte';

const PROJECT = '/home/beispiel/Projekte/claude-code-tower';

async function opened(id = 'beispiel-1') {
  const bridge = createExampleBridge();
  const sessions = await bridge.listSessions();
  const files = new SessionFilesState(bridge);
  const show = async (sessionId: string) =>
    files.open(
      sessions.find((session) => session.id === sessionId)!,
      '',
    );
  await show(id);
  const search = new ProjectSearchState(bridge, files, 0);
  search.open();
  await found(search);

  return { bridge, files, search, show };
}

async function found(search: ProjectSearchState) {
  await vi.waitFor(() => expect(search.searching).toBe(false));
}

describe('ProjectSearchState', () => {
  it('starts with the files the session touched, the last one first', async () => {
    const { search } = await opened();

    expect(search.by).toBe('name');
    expect(search.hits[0]?.path).toBe('Makefile');
    await vi.waitFor(() => expect(search.preview.path).toBe(`${PROJECT}/Makefile`));
  });

  it('finds files by the words of their path', async () => {
    const { search } = await opened();

    search.type('svelte usage');
    await found(search);

    expect(search.hits.map(({ path }) => path)).toEqual(['ui/src/lib/UsageRing.svelte']);
  });

  it('searches for the same text in the files and shows the line', async () => {
    const { search } = await opened();
    search.type('limit');
    await found(search);

    search.searchBy('text');
    await found(search);
    search.select(1);

    expect(search.text).toBe('limit');
    const hit = search.lines!.lines[1]!;
    await vi.waitFor(() => expect(search.preview.path).toBe(`${PROJECT}/${hit.path}`));
    expect(search.preview.place).toEqual({ from: hit.line, lines: [] });
  });

  it('drops the answer to an earlier text and ends its search', async () => {
    const { bridge, search } = await opened();
    const cancel = vi.spyOn(bridge, 'cancelProjectSearch');

    search.type('usage');
    search.type('limits');
    await found(search);

    expect(cancel).toHaveBeenCalled();
    expect(search.hits.map(({ path }) => path)).toEqual(['crates/tower-core/src/limits.rs']);
  });

  it('opens the hit at its line in the project', async () => {
    const { files, search } = await opened();
    search.searchBy('text');
    search.type('tightest');
    await found(search);

    search.openSelected();

    expect(search.shown).toBe(false);
    expect(files.filter).toBe('project');
    await vi.waitFor(() => expect(files.content.place).toEqual({ from: 13, lines: [] }));
    expect(files.selectedPath).toBe(`${PROJECT}/crates/tower-core/src/limits.rs`);
  });

  it('opens the first hit once it is there when Enter came before it', async () => {
    const { files, search } = await opened();

    search.type('usagering');
    search.openSelected();

    await vi.waitFor(() =>
      expect(files.selectedPath).toBe(`${PROJECT}/ui/src/lib/UsageRing.svelte`),
    );
  });

  it('comes back with text and picked hit, for each session on its own', async () => {
    const { search, show } = await opened();
    search.type('rs');
    await found(search);
    search.select(1);
    search.close();

    search.open();
    await found(search);
    expect([search.text, search.selected]).toEqual(['rs', 1]);

    search.close();
    await show('beispiel-2');
    search.open();
    expect(search.text).toBe('');
    search.close();
    await show('beispiel-1');
    search.open();
    await found(search);
    expect([search.text, search.selected]).toEqual(['rs', 1]);
  });

  it('shares with the tree whether ignored files count', async () => {
    const { files, search } = await opened();
    search.type('build.log');
    await found(search);
    expect(search.hits).toEqual([]);

    await search.toggleIgnored();
    await found(search);

    expect(files.showIgnored).toBe(true);
    expect(search.hits.map(({ path }) => path)).toEqual(['target/build.log']);
  });

  it('says that a search failed', async () => {
    const { bridge, search } = await opened();
    vi.spyOn(bridge, 'findProjectFiles').mockRejectedValue(new Error('gone'));

    search.type('usage');
    await found(search);

    expect(search.failed).toBe(true);
  });
});
