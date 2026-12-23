import { acceptCompletion, currentCompletions, startCompletion } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it, vi } from 'vitest';
import type { CodeCompletion, CodeEdit } from '../bridge';
import { completing, type CompletionSource } from './completions';

const IMPORT: CodeEdit = {
  range: { fromLine: 1, fromColumn: 0, toLine: 1, toColumn: 0 },
  text: 'use App\\Rechnung;\n',
};

function completion(some: Partial<CodeCompletion>): CodeCompletion {
  return {
    label: 'Rechnung',
    filter: some.label ?? 'Rechnung',
    detail: '',
    kind: 'type',
    insert: 'Rechnung',
    snippet: false,
    range: null,
    edits: [],
    raw: 'raw',
    ...some,
  };
}

function setUp(
  text: string,
  found: CodeCompletion[],
  some: Partial<CompletionSource> = {},
  incomplete = false,
) {
  const source = {
    ready: () => true,
    completions: vi.fn(async () => ({ items: found, incomplete })),
    info: vi.fn(async () => ({ text: '', edits: [] as CodeEdit[] })),
    draw: () => () => {},
    ...some,
  };
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: text,
      selection: { anchor: text.length },
      extensions: completing(source),
    }),
  });
  return { view, source };
}

/** The list takes no key in its first moment, so that nobody accepts by accident. */
async function accept(view: EditorView) {
  startCompletion(view);
  await vi.waitFor(() => expect(currentCompletions(view.state).length).toBeGreaterThan(0));
  await vi.waitFor(() => expect(acceptCompletion(view)).toBe(true));
}

describe('completions', () => {
  it('replaces the name before the cursor and adds the import above', async () => {
    const { view, source } = setUp('<?php\n\nnew Rech', [completion({ edits: [IMPORT] })]);
    await accept(view);

    expect(source.completions).toHaveBeenCalledWith('<?php\n\nnew Rech', 2, 8);
    expect(view.state.doc.toString()).toBe('<?php\nuse App\\Rechnung;\n\nnew Rechnung');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it('adds an import the server only tells when asked about it', async () => {
    const { view } = setUp('<?php\n\nnew Rech', [completion({})], {
      info: async () => ({ text: '', edits: [IMPORT] }),
    });
    await accept(view);

    await vi.waitFor(() => expect(view.state.doc.toString()).toContain('use App\\Rechnung;'));
    expect(view.state.doc.toString()).toMatch(/new Rechnung$/);
  });

  it('leaves the cursor at the first place to fill in', async () => {
    const { view } = setUp('$a->se', [
      completion({ label: 'setzen', insert: 'setzen(${1:$wert})$0', snippet: true }),
    ]);
    await accept(view);

    expect(view.state.doc.toString()).toBe('$a->setzen($wert)');
    const { from, to } = view.state.selection.main;
    expect(view.state.sliceDoc(from, to)).toBe('$wert');
  });

  it('looks a completion up by its name, not by all that its label says', async () => {
    const more = { label: 'Invoice(use crate::Invoice)', filter: 'Invoice', insert: 'Invoice' };
    const { view } = setUp('use', [completion(more)]);
    startCompletion(view);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(currentCompletions(view.state)).toHaveLength(0);

    const { view: other } = setUp('Inv', [completion(more)]);
    startCompletion(other);
    await vi.waitFor(() =>
      expect(other.dom.querySelector('.cm-completionMatchedText')?.textContent).toBe('Inv'),
    );
    await vi.waitFor(() => expect(acceptCompletion(other)).toBe(true));
    expect(other.state.doc.toString()).toBe('Invoice');
  });

  it('asks again with each letter if the server has more', async () => {
    for (const [incomplete, times] of [
      [true, 2],
      [false, 1],
    ] as const) {
      const { view, source } = setUp('Rec', [completion({})], {}, incomplete);
      startCompletion(view);
      await vi.waitFor(() => expect(currentCompletions(view.state)).toHaveLength(1));
      view.dispatch({
        changes: { from: 3, insert: 'h' },
        selection: { anchor: 4 },
        userEvent: 'input.type',
      });
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(source.completions).toHaveBeenCalledTimes(times);
    }
  });

  it('adds an import that comes while the user types on', async () => {
    let tell = (_: { text: string; edits: CodeEdit[] }) => {};
    const info = () => new Promise<{ text: string; edits: CodeEdit[] }>((done) => (tell = done));
    const { view } = setUp('<?php\n\nnew Rech', [completion({})], { info });
    await accept(view);
    view.dispatch({ changes: { from: view.state.doc.length, insert: '();' } });
    tell({ text: '', edits: [IMPORT] });

    await vi.waitFor(() =>
      expect(view.state.doc.toString()).toBe('<?php\nuse App\\Rechnung;\n\nnew Rechnung();'),
    );
  });

  it('asks nobody while typing without a language server', async () => {
    const { view, source } = setUp('Rec', [completion({})], { ready: () => false });
    view.dispatch({ changes: { from: 3, insert: 'h' }, userEvent: 'input.type' });
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(source.completions).not.toHaveBeenCalled();
  });
});
