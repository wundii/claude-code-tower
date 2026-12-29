import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Bridge, EditedFile, EditStatus, MergePart, OpenedFile } from '../bridge';
import { createExampleBridge } from '../bridge/example';
import { FileEditorState } from './fileEditor.svelte';
import { movedPath } from './renaming.svelte';

const PATH = '/projekt/a.php';

function setUp(texts: Record<string, string> = { [PATH]: 'eins\nzwei\ndrei\n' }) {
  const calls: string[] = [];
  const typed: { path: string; generation: number; revision: number; text: string }[] = [];
  let tell: (file: EditedFile) => void = () => {};
  let generation = 0;
  const editFile = vi.fn(async (path: string, of: number, revision: number, text: string) => {
    typed.push({ path, generation: of, revision, text });
    calls.push(`edit ${path}`);
  });
  const bridge: Bridge = {
    ...createExampleBridge(),
    onEditedFileChanged: (listener) => (tell = listener),
    openForEditing: async (path): Promise<OpenedFile> => {
      calls.push(`open ${path}`);
      const text = texts[path];
      if (text === undefined) return { kind: 'locked', reason: 'outside' };
      generation += 10;
      return { kind: 'text', language: 'php', file: file({ path, generation, text }) };
    },
    editFile,
    closeEditedFile: async (path) => void calls.push(`close ${path}`),
    saveEditedFile: async (path) => void calls.push(`save ${path}`),
    loadEditConflict: vi.fn(async (): Promise<MergePart[] | null> => []),
    decideEditConflict: vi.fn(async () => {}),
  };
  const help = {
    onOnlyToSee: vi.fn(),
    onFailure: vi.fn(),
    label: (path: string) => path,
    draw: () => () => {},
    onNoName: vi.fn(),
    onNoServer: vi.fn(),
    onRenamed: vi.fn(),
    onRenameUndone: vi.fn(),
    onToClaude: vi.fn(),
  };
  const editor = new FileEditorState(bridge, help);

  return { editor, bridge, help, calls, typed, editFile, tell: (one: EditedFile) => tell(one) };
}

function file(some: Partial<EditedFile>): EditedFile {
  return {
    path: PATH,
    generation: 10,
    status: { kind: 'saved' },
    canTakeBack: false,
    text: null,
    changes: [],
    byOthers: false,
    ...some,
  };
}

const conflict = (number: number): EditStatus => ({
  kind: 'conflict',
  number,
  overlaps: 1,
  deleted: false,
});

/** Types at the cursor, like the keyboard does. */
function type(editor: FileEditorState, text: string) {
  const content = editor.buffer?.dom.querySelector('.cm-content');
  // CodeMirror keeps its view at the element it draws the text into.
  const view = (content as unknown as { cmTile: { view: import('@codemirror/view').EditorView } })
    .cmTile.view;
  view.dispatch(view.state.replaceSelection(text), { userEvent: 'input.type' });
}

afterEach(() => vi.useRealTimers());

describe('typing', () => {
  it('sends the whole text with each change, on the text of the core it was typed on', async () => {
    const { editor, typed } = setUp();
    await editor.open(PATH, '/projekt', null);
    type(editor, 'a');
    type(editor, 'b');

    expect(typed).toEqual([
      { path: PATH, generation: 10, revision: 1, text: 'aeins\nzwei\ndrei\n' },
      { path: PATH, generation: 10, revision: 2, text: 'abeins\nzwei\ndrei\n' },
    ]);
  });

  it('shows a new text of the core without sending it back', async () => {
    const { editor, typed, tell } = setUp();
    await editor.open(PATH, '/projekt', null);
    tell(file({ generation: 11, text: 'eins\nvon Claude\ndrei\n' }));

    expect(editor.buffer?.text).toBe('eins\nvon Claude\ndrei\n');
    expect(typed).toEqual([]);

    type(editor, 'x');
    expect(typed.at(-1)).toMatchObject({ generation: 11, text: 'xeins\nvon Claude\ndrei\n' });
  });

  it('drops what the core said about an older text', async () => {
    const { editor, tell } = setUp();
    await editor.open(PATH, '/projekt', null);
    tell(file({ generation: 12, text: 'neu\n' }));
    tell(file({ generation: 11, text: 'alt\n', status: { kind: 'gone' } }));

    expect(editor.buffer?.text).toBe('neu\n');
    expect(editor.status.kind).toBe('saved');
  });

  it('keeps signs that other editors take for the end of a line', async () => {
    const { editor, typed } = setUp({ [PATH]: 'a\u2028b\fc\n' });
    await editor.open(PATH, '/projekt', null);
    type(editor, 'x');

    expect(typed[0]?.text).toBe('xa\u2028b\fc\n');
  });
});

describe('opening and closing', () => {
  it('closes a file only once all that was typed is there', async () => {
    const { editor, calls, editFile } = setUp();
    await editor.open(PATH, '/projekt', null);
    let arrive = () => {};
    editFile.mockImplementationOnce(
      () => new Promise((resolve) => (arrive = () => (calls.push('edit arrived'), resolve()))),
    );
    type(editor, 'a');
    editor.close();
    expect(editor.shown).toBe(false);
    await new Promise((resolve) => setTimeout(resolve));
    expect(calls).not.toContain(`close ${PATH}`);

    arrive();
    await vi.waitFor(() => expect(calls.at(-1)).toBe(`close ${PATH}`));
    expect(calls.at(-2)).toBe('edit arrived');
  });

  it('opens the same file again after it was closed', async () => {
    const { editor, calls } = setUp();
    await editor.open(PATH, '/projekt', null);
    editor.close();
    await editor.open(PATH, '/projekt', null);

    expect(editor.shown).toBe(true);
    expect(calls).toEqual([`open ${PATH}`, `close ${PATH}`, `open ${PATH}`]);
  });

  it('closes the file before when another one is opened', async () => {
    const { editor, calls } = setUp({ [PATH]: 'a', '/projekt/b.php': 'b' });
    await editor.open(PATH, '/projekt', null);
    await editor.open('/projekt/b.php', '/projekt', null);

    expect(editor.path).toBe('/projekt/b.php');
    expect(calls.at(-1)).toBe(`close ${PATH}`);
  });

  it('keeps what is typed when the file shown is opened at another place', async () => {
    const { editor } = setUp();
    await editor.open(PATH, '/projekt', null);
    type(editor, 'neu ');
    await editor.open(PATH, '/projekt', { from: 3, lines: ['drei'] });

    expect(editor.buffer?.text).toBe('neu eins\nzwei\ndrei\n');
    expect(editor.cursor.line).toBe(2);
  });

  it('leaves a file that cannot be edited to the viewer', async () => {
    const { editor, help } = setUp();
    await editor.open('/woanders/c.php', '/projekt', null);

    expect(editor.shown).toBe(false);
    expect(help.onOnlyToSee).toHaveBeenCalledWith('/woanders/c.php', '/projekt', null, 'outside');
  });
});

describe('the changes', () => {
  it('are marked in the order of the file and stepped through round the ends', async () => {
    const { editor } = setUp();
    const others = [{ from: 1, lines: ['eins'] }];
    await editor.open(PATH, '/projekt', { from: 3, lines: ['drei'], others });
    expect(editor.changes).toEqual([
      { from: 1, to: 1 },
      { from: 3, to: 3 },
    ]);
    expect(editor.change).toBe(1);

    editor.stepChange(1);
    expect([editor.change, editor.cursor.line]).toEqual([0, 0]);
  });

  it('move along with the text', async () => {
    const { editor } = setUp();
    await editor.open(PATH, '/projekt', { from: 3, lines: ['drei'] });
    editor.goToLine(1);
    type(editor, 'neu\n');

    expect(editor.changes).toEqual([{ from: 4, to: 4 }]);
  });
});

describe('a conflict', () => {
  it('is decided by its number', async () => {
    const { editor, bridge, tell } = setUp();
    await editor.open(PATH, '/projekt', null);
    tell(file({ status: conflict(7) }));
    await editor.decide({ kind: 'mine' });

    expect(bridge.decideEditConflict).toHaveBeenCalledWith(PATH, 7, { kind: 'mine' });
  });

  it('asks for a choice where both changed the same, and sends them in order', async () => {
    const { editor, bridge, tell } = setUp();
    await editor.open(PATH, '/projekt', null);
    vi.mocked(bridge.loadEditConflict).mockResolvedValue([
      { kind: 'overlap', mine: 'a', theirs: 'b' },
      { kind: 'settled', text: 'x' },
      { kind: 'overlap', mine: 'c', theirs: 'd' },
    ]);
    tell(file({ status: conflict(7) }));
    await editor.bringTogether();
    expect(editor.overlaps).toHaveLength(2);

    editor.choices[0] = 'theirs';
    await editor.applyChoices();
    expect(bridge.decideEditConflict).not.toHaveBeenCalled();

    editor.choices[1] = 'mine';
    await editor.applyChoices();
    expect(bridge.decideEditConflict).toHaveBeenCalledWith(PATH, 7, {
      kind: 'together',
      choices: ['theirs', 'mine'],
    });
  });

  it('forgets the choices once there is another one', async () => {
    const { editor, bridge, tell } = setUp();
    await editor.open(PATH, '/projekt', null);
    vi.mocked(bridge.loadEditConflict).mockResolvedValue([
      { kind: 'overlap', mine: 'a', theirs: 'b' },
    ]);
    tell(file({ status: conflict(7) }));
    await editor.bringTogether();
    tell(file({ status: conflict(8) }));

    expect(editor.overlaps).toBeNull();
  });
});

it('finds a text and shows the first place after the cursor', async () => {
  const { editor } = setUp({ [PATH]: 'ab\nAB\nab\n' });
  await editor.open(PATH, '/projekt', { from: 2, lines: ['AB'] });
  editor.search.show('ab');
  editor.find('ab');

  expect([editor.search.total, editor.search.position]).toEqual([3, 1]);
  expect(editor.hitLines).toEqual([1, 2, 3]);
});

describe('lines someone else changed', () => {
  const changed = (oldFrom: number, oldTo: number, newFrom: number, newTo: number) => ({
    oldFrom,
    oldTo,
    newFrom,
    newTo,
  });

  it('marks them beside those that are marked, which keep their place', async () => {
    const { editor, tell } = setUp();
    await editor.open(PATH, '/projekt', null);
    editor.buffer?.markChanges([{ from: 3, to: 3 }]);
    tell(
      file({
        generation: 11,
        text: 'neu\nneuer\neins\nzwei\ndrei\nvier\n',
        changes: [changed(0, 0, 0, 2), changed(3, 3, 5, 6)],
        byOthers: true,
      }),
    );

    expect(editor.buffer?.text).toBe('neu\nneuer\neins\nzwei\ndrei\nvier\n');
    expect(editor.changes).toEqual([
      { from: 1, to: 2 },
      { from: 5, to: 5 },
      { from: 6, to: 6 },
    ]);
  });

  it('marks nothing for a text of the user, and nothing where lines only went', async () => {
    const { editor, tell } = setUp();
    await editor.open(PATH, '/projekt', null);
    tell(
      file({
        generation: 11,
        text: 'eins\ndrei\n',
        changes: [changed(1, 2, 1, 1)],
        byOthers: true,
      }),
    );
    tell(file({ generation: 12, text: 'ein\ndrei\n', changes: [changed(0, 1, 0, 1)] }));

    expect(editor.buffer?.text).toBe('ein\ndrei\n');
    expect(editor.changes).toEqual([]);
  });

  it('gets the text right even if the lines count on another one', async () => {
    const { editor, tell } = setUp();
    await editor.open(PATH, '/projekt', null);
    type(editor, 'x\ny\n');
    tell(
      file({
        generation: 11,
        text: 'eins\nZWEI\ndrei\n',
        changes: [changed(1, 2, 1, 2)],
        byOthers: true,
      }),
    );

    expect(editor.buffer?.text).toBe('eins\nZWEI\ndrei\n');
    expect(editor.changes).toEqual([{ from: 2, to: 2 }]);
  });

  it('goes with F7 to the next one after the cursor, round at the ends', async () => {
    const { editor } = setUp();
    await editor.open(PATH, '/projekt', null);
    editor.changes = [
      { from: 1, to: 1 },
      { from: 3, to: 3 },
    ];
    editor.stepChange(1);
    expect(editor.cursor.line).toBe(2);
    editor.stepChange(1);
    expect(editor.cursor.line).toBe(0);
    editor.stepChange(-1);
    expect(editor.change).toBe(1);
  });
});

describe('renaming', () => {
  const MOVED = '/projekt/b.php';

  async function renaming() {
    const all = setUp({ [PATH]: 'class A {}\n', [MOVED]: 'class B {}\n' });
    const { bridge, editor } = all;
    bridge.codeName = async () => ({
      name: 'A',
      range: { fromLine: 0, fromColumn: 6, toLine: 0, toColumn: 7 },
    });
    bridge.previewRename = vi.fn(async () => ({
      plan: 7,
      files: [{ path: PATH, newPath: MOVED, places: [] }],
      folders: [],
    }));
    bridge.renameCode = vi.fn(async () => {});
    bridge.undoRename = vi.fn(async () => {});
    await editor.open(PATH, '/projekt', null);
    editor.buffer?.goTo({ line: 0, column: 6 });
    await editor.startRename();
    editor.renaming.look('B');
    return all;
  }

  it('saves first, shows the places, and follows the file to its new name and back', async () => {
    const { editor, bridge, help, calls } = await renaming();
    expect(calls).toContain(`save ${PATH}`);
    expect(editor.renaming.looking).toBe(true);
    await vi.waitFor(() => expect(editor.renaming.preview?.plan).toBe(7));

    await editor.rename('B');
    expect(bridge.renameCode).toHaveBeenCalledWith(7);
    expect(editor.renaming.named).toBeNull();
    expect(editor.path).toBe(MOVED);
    expect(editor.cursor).toEqual({ line: 0, column: 6 });

    const [old, now, undo] = help.onRenamed.mock.calls[0] as [string, string, () => void];
    expect([old, now]).toEqual(['A', 'B']);
    undo();
    await vi.waitFor(() => expect(help.onRenameUndone).toHaveBeenCalledWith(null));
    expect(editor.path).toBe(PATH);
  });

  it('follows the file into the folder of a renamed module', () => {
    const moves = [
      { from: '/p/shapes.rs', to: '/p/forms.rs' },
      { from: '/p/shapes', to: '/p/forms' },
    ];

    expect(movedPath(moves, '/p/shapes.rs')).toBe('/p/forms.rs');
    expect(movedPath(moves, '/p/shapes/round.rs')).toBe('/p/forms/round.rs');
    expect(movedPath(moves, '/p/shapes_old.rs')).toBe('/p/shapes_old.rs');
  });

  it('stays open and says why if it does not work', async () => {
    const { editor, bridge, help } = await renaming();
    await vi.waitFor(() => expect(editor.renaming.preview).not.toBeNull());
    bridge.renameCode = vi.fn(async () => Promise.reject({ kind: 'claudeWrites', path: PATH }));

    await editor.rename('B');
    expect(editor.renaming.error).toEqual({ kind: 'claudeWrites', path: PATH });
    expect(editor.renaming.named).not.toBeNull();
    expect(editor.path).toBe(PATH);
    expect(help.onRenamed).not.toHaveBeenCalled();
  });

  it('counts only the answer to the last name', async () => {
    const { editor, bridge } = await renaming();
    await vi.waitFor(() => expect(editor.renaming.preview).not.toBeNull());
    editor.renaming.look('C');
    editor.renaming.look('A');
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(editor.renaming.preview).toBeNull();
    expect(editor.renaming.looking).toBe(false);
    expect(bridge.previewRename).toHaveBeenCalledTimes(1);
  });
});

describe('without a language server', () => {
  it('says why there is nothing to suggest or rename, and asks nobody', async () => {
    const { editor, bridge, help } = setUp();
    bridge.codeName = vi.fn(async () => null);
    await editor.open(PATH, '/projekt', null);

    for (const why of ['off', 'incomplete', 'unknown'] as const) {
      bridge.codeSupport = async () => why;
      await editor.suggest();
      await editor.startRename();
      expect(help.onNoServer.mock.calls.splice(0)).toEqual([[why], [why]]);
    }
    expect(bridge.codeName).not.toHaveBeenCalled();
    expect(editor.renaming.named).toBeNull();
  });

  it('tells no name from no answer', async () => {
    const { editor, bridge, help } = setUp();
    bridge.codeSupport = async () => 'ready';
    await editor.open(PATH, '/projekt', null);

    bridge.codeName = async () => null;
    await editor.startRename();
    bridge.codeName = async () => Promise.reject({ kind: 'noAnswer' });
    await editor.startRename();
    expect(help.onNoName.mock.calls).toEqual([[null], [{ kind: 'noAnswer' }]]);
  });

  it('asks while typing only as long as it is switched on', async () => {
    vi.useFakeTimers();
    const { editor, bridge } = setUp();
    let on = false;
    bridge.codeTokens = async () => (on ? [] : null);
    bridge.codeCompletions = vi.fn(async () => ({ items: [], incomplete: false }));
    await editor.open(PATH, '/projekt', null);
    const typeAndRest = async () => {
      type(editor, 'a');
      await vi.advanceTimersByTimeAsync(1000);
    };
    await vi.advanceTimersByTimeAsync(10);
    await typeAndRest();
    expect(bridge.codeCompletions).not.toHaveBeenCalled();

    on = true;
    await typeAndRest();
    await typeAndRest();
    expect(bridge.codeCompletions).toHaveBeenCalled();

    on = false;
    await typeAndRest();
    vi.mocked(bridge.codeCompletions).mockClear();
    await typeAndRest();
    expect(bridge.codeCompletions).not.toHaveBeenCalled();
  });
});

describe('a change that may be long ago', () => {
  it('marks only what still stands there, but goes to where it was', async () => {
    const { editor } = setUp();
    const place = { from: 3, lines: ['längst weg'], others: [{ from: 1, lines: ['zwei'] }] };
    await editor.open(PATH, '/projekt', place, 'gitLog');
    expect(editor.origin).toBe('gitLog');
    expect(editor.changes).toEqual([{ from: 2, to: 2 }]);

    await editor.open(PATH, '/projekt', { from: 3, lines: ['längst weg'] }, 'gitLog');
    expect(editor.changes).toEqual([]);
    expect(editor.cursor.line).toBe(2);
  });
});

describe('what is wrong in the file', () => {
  const problem = (line: number, kind: 'error' | 'unused') => ({
    range: { fromLine: line, fromColumn: 0, toLine: line, toColumn: 4 },
    kind,
    text: `${kind} ${line}`,
  });

  it('is shown, and F2 goes from one to the next and round', async () => {
    const { editor, bridge } = setUp();
    bridge.codeProblems = async () => [
      problem(0, 'error'),
      problem(1, 'unused'),
      problem(2, 'error'),
    ];
    await editor.open(PATH, '/projekt', null);
    await vi.waitFor(() => expect(editor.problems).toHaveLength(3));

    editor.stepProblem(1);
    expect(editor.problem?.text).toBe('error 2');
    editor.stepProblem(1);
    expect(editor.problem?.text).toBe('error 0');
  });

  it('is asked again after an answer to a text that is no longer there', async () => {
    const { editor, bridge } = setUp();
    let answer: (found: ReturnType<typeof problem>[]) => void = () => {};
    const asked: string[] = [];
    bridge.codeProblems = (_path, text) => {
      asked.push(text);
      return asked.length === 1
        ? new Promise((resolve) => (answer = resolve))
        : Promise.resolve([]);
    };
    await editor.open(PATH, '/projekt', null);
    await vi.waitFor(() => expect(asked).toHaveLength(1));

    editor.buffer?.replace('neu\n');
    answer([problem(0, 'error')]);
    editor.stepProblem(1);

    expect(editor.problems).toEqual([]);
  });
});

describe('a passage for Claude', () => {
  it('is the line of the cursor if nothing is marked', async () => {
    const { editor, help } = setUp();
    await editor.open(PATH, '/projekt', null);
    editor.goToLine(2);

    editor.giveToClaude();

    expect(help.onToClaude).toHaveBeenCalledWith(
      { path: PATH, language: 'php', text: 'zwei', lines: { from: 2, to: 2 } },
      'conversation',
    );
  });
});

describe('the marks of a change', () => {
  it('leave out what only stands around it', async () => {
    const { editor } = setUp();
    const edits = { runs: [{ at: 1, count: 1 }], first: 1 };
    await editor.open(PATH, '/projekt', { from: 1, lines: ['eins', 'zwei', 'drei'], edits });

    expect(editor.changes).toEqual([{ from: 2, to: 2 }]);
    expect(editor.cursor.line).toBe(1);
  });

  it('go with a line that is taken out', async () => {
    const { editor } = setUp();
    await editor.open(PATH, '/projekt', { from: 2, lines: ['zwei'] });
    editor.buffer?.replace('eins\ndrei\n');

    expect(editor.buffer?.changes).toEqual([]);
  });

  it('are none where lines only went away, but the cursor stands there', async () => {
    const { editor } = setUp();
    const edits = { runs: [], first: 2 };
    await editor.open(PATH, '/projekt', { from: 1, lines: ['eins', 'zwei', 'drei'], edits });

    expect(editor.changes).toEqual([]);
    expect(editor.cursor.line).toBe(2);
  });
});
