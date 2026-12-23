import { EditorSelection, EditorState, type TransactionSpec } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import {
  blockEditing,
  blockField,
  markBlock,
  moveTo,
  pasteBlock,
  toggleColumnMode,
  typeInBlock,
} from './blocks';
import { edgesOf, type Block } from './columns';

function editor(text: string, block?: Block): EditorView {
  const view = new EditorView({
    state: EditorState.create({ doc: text, extensions: blockEditing() }),
  });
  if (block) view.dispatch(markBlock(view.state, block));
  return view;
}

function block(top: number, left: number, bottom: number, right: number): Block {
  return { anchorLine: top, anchorColumn: left, headLine: bottom, headColumn: right };
}

function press(view: EditorView, key: string, modifiers: Partial<KeyboardEventInit> = {}) {
  return runScopeHandlers(view, new KeyboardEvent('keydown', { key, ...modifiers }), 'editor');
}

const TEXT = 'ab1\ncd2\n\nef3';

describe('typing in a block', () => {
  it('puts the text into every line, also into the short ones, and goes on', () => {
    const view = editor(TEXT, block(0, 2, 3, 2));
    view.dispatch(typeInBlock(view.state, 'x') as TransactionSpec);
    view.dispatch(typeInBlock(view.state, 'y') as TransactionSpec);

    expect(view.state.doc.toString()).toBe('abxy1\ncdxy2\n  xy\nefxy3');
  });

  it('replaces what the block holds', () => {
    const view = editor(TEXT, block(0, 0, 1, 2));
    view.dispatch(typeInBlock(view.state, '-') as TransactionSpec);

    expect(view.state.doc.toString()).toBe('-1\n-2\n\nef3');
  });

  it('is left to the editor without a block', () => {
    expect(typeInBlock(editor(TEXT).state, 'x')).toBeNull();
  });
});

describe('the keys of a block', () => {
  it('delete one column and never join lines', () => {
    const view = editor(TEXT, block(0, 1, 3, 1));

    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe('b1\nd2\n\nf3');
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe('b1\nd2\n\nf3');
  });

  it('mark it in the column mode, and only there', () => {
    const view = editor(TEXT);
    press(view, 'ArrowDown', { shiftKey: true });
    expect(view.state.field(blockField)).toBeNull();

    toggleColumnMode(view);
    press(view, 'ArrowDown', { shiftKey: true });
    press(view, 'ArrowRight', { shiftKey: true });
    expect(edgesOf(view.state.field(blockField)!)).toEqual({
      top: 0,
      bottom: 1,
      left: 0,
      right: 1,
    });
    expect(view.state.selection.ranges.map(({ from, to }) => [from, to])).toEqual([
      [0, 1],
      [4, 5],
    ]);
  });

  it('move it, and it stays marked', () => {
    const view = editor(TEXT, block(0, 0, 1, 1));
    press(view, 'ArrowRight', { altKey: true, shiftKey: true });

    expect(view.state.doc.toString()).toBe('ba1\ndc2\n\nef3');
    expect(edgesOf(view.state.field(blockField)!)).toMatchObject({ left: 1, right: 2 });

    press(view, 'ArrowDown', { altKey: true, shiftKey: true });
    expect(view.state.doc.toString()).toBe('b1\nda2\n c\nef3');
  });

  it('move whole lines where no block is marked', () => {
    const view = editor(TEXT);
    press(view, 'ArrowDown', { altKey: true, shiftKey: true });

    expect(view.state.doc.toString()).toBe('cd2\nab1\n\nef3');
  });
});

describe('a block that is moved', () => {
  it('adds the lines it needs at the end', () => {
    const view = editor('a1\nb2', block(0, 1, 1, 2));
    view.dispatch(moveTo(view.state, edgesOf(view.state.field(blockField)!), 1, 1));

    expect(view.state.doc.toString()).toBe('a\nb1\n 2');
  });

  it('is pasted as a block at the cursor', () => {
    const view = editor('ab\ncd');
    view.dispatch({ selection: EditorSelection.cursor(1) });
    view.dispatch(pasteBlock(view.state, ['1', '2', '3']));

    expect(view.state.doc.toString()).toBe('a1b\nc2d\n 3');
  });
});
