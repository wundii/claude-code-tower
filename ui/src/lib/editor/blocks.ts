// Selecting, typing in and moving blocks of columns in the editor (spec 0045). What happens to
// the lines is worked out in `columns.ts`; here it is tied to the keyboard and the mouse.

import {
  EditorSelection,
  EditorState,
  Prec,
  StateEffect,
  StateField,
  type ChangeSpec,
  type Extension,
  type SelectionRange,
  type TransactionSpec,
} from '@codemirror/state';
import {
  EditorView,
  keymap,
  layer,
  RectangleMarker,
  ViewPlugin,
  type Command,
} from '@codemirror/view';
import { indentUnit } from '@codemirror/language';
import {
  blankBefore,
  columnAt,
  dropColumn,
  edgesOf,
  gapTo,
  moveBlock,
  offsetAt,
  putIn,
  stepFrom,
  takeOut,
  textOf,
  type Block,
  type Edges,
} from './columns';

const setBlock = StateEffect.define<Block | null>();
/** Where something that is dragged would land. */
const setDrop = StateEffect.define<Edges | null>();

/** The marked block. It is over with the next change or selection that is not one of a block. */
export const blockField = StateField.define<Block | null>({
  create: () => null,
  update(block, transaction) {
    for (const effect of transaction.effects) if (effect.is(setBlock)) return effect.value;

    return transaction.docChanged || transaction.selection ? null : block;
  },
});

const dropField = StateField.define<Edges | null>({
  create: () => null,
  update(drop, transaction) {
    for (const effect of transaction.effects) if (effect.is(setDrop)) return effect.value;

    return drop;
  },
});

/** One range for each line of the block; at the end of a line that is too short. */
function selectionOf(state: EditorState, block: Block): EditorSelection {
  const { top, bottom } = edgesOf(block);
  const ranges: SelectionRange[] = [];
  for (let number = top; number <= Math.min(bottom, state.doc.lines - 1); number += 1) {
    const line = state.doc.line(number + 1);
    const at = (column: number) => line.from + offsetAt(line.text, column, state.tabSize);
    ranges.push(EditorSelection.range(at(block.anchorColumn), at(block.headColumn)));
  }

  return EditorSelection.create(ranges, block.headLine >= block.anchorLine ? ranges.length - 1 : 0);
}

/** A transaction that marks the block. */
export function markBlock(state: EditorState, block: Block): TransactionSpec {
  return { selection: selectionOf(state, block), effects: setBlock.of(block) };
}

/** Changes some lines and marks a block in the result. */
function changeLines(
  state: EditorState,
  first: number,
  last: number,
  block: Block,
  userEvent: string,
  change: (lines: string[], first: number) => string[],
): TransactionSpec {
  const end = Math.min(last, state.doc.lines - 1);
  const before: string[] = [];
  for (let number = first; number <= end; number += 1) before.push(state.doc.line(number + 1).text);

  const changes: ChangeSpec[] = [];
  const after = change(before, first);
  after.forEach((text, index) => {
    if (index >= before.length) {
      changes.push({ from: state.doc.length, insert: `\n${text}` });
      return;
    }
    if (text === before[index]) return;

    const { from, to } = state.doc.line(first + index + 1);
    changes.push({ from, to, insert: text });
  });

  const changed = state.update({ changes }).state;
  return { changes, ...markBlock(changed, block), userEvent, scrollIntoView: true };
}

function shifted(edges: Edges, by: number): Edges {
  return { ...edges, top: edges.top - by, bottom: edges.bottom - by };
}

function blockAt({ top, bottom, left, right }: Edges): Block {
  return { anchorLine: top, anchorColumn: left, headLine: bottom, headColumn: right };
}

/** Moves or copies the marked block; `line` and `column` count without the block. */
export function moveTo(
  state: EditorState,
  edges: Edges,
  line: number,
  column: number,
  copy = false,
): TransactionSpec {
  const top = Math.max(0, line);
  const left = Math.max(0, column);
  const first = Math.min(edges.top, top);
  const last = Math.max(edges.bottom, top + edges.bottom - edges.top);
  const landed: Edges = {
    top,
    bottom: top + edges.bottom - edges.top,
    left,
    right: left + edges.right - edges.left,
  };

  return changeLines(
    state,
    first,
    last,
    blockAt(landed),
    'move.block',
    (lines, from) =>
      moveBlock(lines, shifted(edges, from), top - from, left, state.tabSize, copy).lines,
  );
}

/** Puts the same text into every line of the block, in place of what it holds. */
export function typeInBlock(state: EditorState, text: string): TransactionSpec | null {
  const block = state.field(blockField, false);
  if (!block || text.includes('\n')) return null;

  const edges = edgesOf(block);
  const { tabSize } = state;
  // Counted from the column on, as a tab is as wide as where it stands lets it be.
  const column = columnAt(' '.repeat(edges.left) + text, edges.left + text.length, tabSize);
  const typed = blockAt({ ...edges, left: column, right: column });

  return changeLines(state, edges.top, edges.bottom, typed, 'input.type', (lines) =>
    lines.map((line) => {
      const from = offsetAt(line, edges.left, tabSize);
      const to = offsetAt(line, edges.right, tabSize);
      return line.slice(0, from) + gapTo(line, edges.left, tabSize) + text + line.slice(to);
    }),
  );
}

/** Deletes the block, or one column beside it if it has no width. */
function deleteBlock(direction: -1 | 1): Command {
  return (view) => {
    const block = view.state.field(blockField, false);
    if (!block) return false;

    let edges = edgesOf(block);
    if (edges.left === edges.right) {
      if (direction === -1 && edges.left === 0) return true;
      edges =
        direction === -1
          ? { ...edges, left: edges.left - 1 }
          : { ...edges, right: edges.right + 1 };
    }
    const empty = blockAt({ ...edges, right: edges.left });
    view.dispatch(
      changeLines(view.state, edges.top, edges.bottom, empty, 'delete.block', (lines, from) =>
        takeOut(lines, shifted(edges, from), view.state.tabSize),
      ),
    );
    return true;
  };
}

/** Tab in a block: what stands in and behind it goes to the next step, in every line alike.
 *  With Shift it goes back, as far as all lines have room for it. */
function indentBlock(direction: -1 | 1): Command {
  return (view) => {
    const { state } = view;
    const block = state.field(blockField, false);
    if (!block) return false;
    if (state.readOnly) return true;

    const { tabSize } = state;
    const unit = state.facet(indentUnit);
    const width = unit === '\t' ? tabSize : unit.length;
    const edges = edgesOf(block);
    const target = stepFrom(edges.left, width, direction);
    if (direction === 1 && edges.left === edges.right) {
      const typed = typeInBlock(state, unit === '\t' ? unit : ' '.repeat(target - edges.left));
      if (typed) view.dispatch(typed);
      return true;
    }

    let by = target - edges.left;
    if (direction === -1) {
      const lines: string[] = [];
      for (let number = edges.top; number <= edges.bottom; number += 1) {
        lines.push(state.doc.line(number + 1).text);
      }
      by = -blankBefore(lines, edges.left, -by, tabSize);
    }
    if (by === 0) return true;

    const moved = {
      ...block,
      anchorColumn: block.anchorColumn + by,
      headColumn: block.headColumn + by,
    };
    view.dispatch(
      changeLines(state, edges.top, edges.bottom, moved, 'input.indent', (lines) =>
        lines.map((line) => {
          const at = offsetAt(line, edges.left, tabSize);
          // A line that ends before the block has nothing to move.
          if (columnAt(line, line.length, tabSize) < edges.left || at === line.length) return line;
          if (by > 0) {
            const added = unit === '\t' ? unit : ' '.repeat(by);
            return line.slice(0, at) + added + line.slice(at);
          }
          return line.slice(0, offsetAt(line, edges.left + by, tabSize)) + line.slice(at);
        }),
      ),
    );
    return true;
  };
}

/** The arrows alone move the block's cursors, all by one column or one line. */
function stepBlock(lines: number, columns: number): Command {
  return (view) => {
    const { state } = view;
    const block = state.field(blockField, false);
    if (!block) return false;

    const { top, bottom, left, right } = edgesOf(block);
    // Something marked is only left first, to the side the arrow points to.
    const from = left < right ? (columns > 0 ? right : left) : left;
    const column = left < right && columns !== 0 ? from : Math.max(0, from + columns);
    const by = Math.max(-top, Math.min(lines, state.doc.lines - 1 - bottom));
    const moved = {
      anchorLine: block.anchorLine + by,
      anchorColumn: column,
      headLine: block.headLine + by,
      headColumn: column,
    };
    view.dispatch({ ...markBlock(state, moved), scrollIntoView: true, userEvent: 'select' });
    return true;
  };
}

/** Whether there are several cursors, each in a line of its own, as a block leaves them. */
function isOnePerLine(state: EditorState): boolean {
  const { ranges } = state.selection;
  const lines = ranges.map(({ head }) => state.doc.lineAt(head).number);
  return ranges.length > 1 && new Set(lines).size === lines.length;
}

/** Where a cursor gets by a jump over the next word. It never leaves its line: the cursors of
 *  a block would run into each other. */
function wordFrom(view: EditorView, head: number, forward: boolean): number {
  const line = view.state.doc.lineAt(head);
  const { head: to } = view.moveByGroup(EditorSelection.cursor(head), forward);
  return Math.max(line.from, Math.min(to, line.to));
}

/** Every cursor jumps over the next word of its own line; `extend` marks what is between. */
function jumpWord(forward: boolean, extend: boolean): Command {
  return (view) => {
    const { selection } = view.state;
    if (!isOnePerLine(view.state)) return false;

    const ranges = selection.ranges.map(({ anchor, head }) => {
      const to = wordFrom(view, head, forward);
      return EditorSelection.range(extend ? anchor : to, to);
    });
    view.dispatch({
      selection: EditorSelection.create(ranges, selection.mainIndex),
      scrollIntoView: true,
      userEvent: 'select',
    });
    return true;
  };
}

/** Deletes the next word at every cursor, or what is marked. */
function deleteWord(forward: boolean): Command {
  return (view) => {
    const { state } = view;
    if (!isOnePerLine(state)) return false;
    if (state.readOnly) return true;

    const changes = state.selection.ranges.map(({ from, to, empty, head }) => {
      const other = empty ? wordFrom(view, head, forward) : head;
      return { from: Math.min(from, other), to: Math.max(to, other) };
    });
    view.dispatch({ changes, scrollIntoView: true, userEvent: 'delete.group' });
    return true;
  };
}

/** Puts texts below each other, at the place of the cursor or of the block. */
export function pasteBlock(state: EditorState, texts: string[]): TransactionSpec {
  const block = state.field(blockField, false);
  const head = state.doc.lineAt(state.selection.main.from);
  const cursor = columnAt(head.text, state.selection.main.from - head.from, state.tabSize);
  const at = block
    ? edgesOf(block)
    : { top: head.number - 1, bottom: head.number - 1, left: cursor, right: cursor };
  const width = Math.max(0, ...texts.map((text) => columnAt(text, text.length, state.tabSize)));
  const landed = blockAt({
    top: at.top,
    bottom: at.top + texts.length - 1,
    left: at.left + width,
    right: at.left + width,
  });

  return changeLines(
    state,
    at.top,
    Math.max(at.bottom, at.top + texts.length - 1),
    landed,
    'input.paste',
    (lines, from) =>
      putIn(
        takeOut(lines, shifted(at, from), state.tabSize),
        texts,
        at.top - from,
        at.left,
        state.tabSize,
      ),
  );
}

/** Makes the block larger or smaller at its moving corner. Without one, `begins` marks a new
 *  one from the cursor on; else the editor has the key. */
function extendBlock(lines: number, columns: number, begins: boolean): Command {
  return (view) => {
    const { state } = view;
    if (!begins && !state.field(blockField)) return false;

    const cell = (offset: number) => {
      const line = state.doc.lineAt(offset);
      return {
        line: line.number - 1,
        column: columnAt(line.text, offset - line.from, state.tabSize),
      };
    };
    const anchor = cell(state.selection.main.anchor);
    const head = cell(state.selection.main.head);
    const block = state.field(blockField) ?? {
      anchorLine: anchor.line,
      anchorColumn: anchor.column,
      headLine: head.line,
      headColumn: head.column,
    };
    const headLine = Math.min(state.doc.lines - 1, Math.max(0, block.headLine + lines));
    const headColumn = Math.max(0, block.headColumn + columns);
    view.dispatch({
      ...markBlock(state, { ...block, headLine, headColumn }),
      scrollIntoView: true,
      userEvent: 'select',
    });
    return true;
  };
}

/** Moves the marked block by keyboard. */
function moveBlockBy(lines: number, columns: number): Command {
  return (view) => {
    const block = view.state.field(blockField, false);
    const edges = block ? edgesOf(block) : null;
    if (!edges || edges.left === edges.right) return false;

    if (edges.top + lines >= 0 && edges.left + columns >= 0) {
      view.dispatch(moveTo(view.state, edges, edges.top + lines, edges.left + columns));
    }
    return true;
  };
}

/** Line and column under the pointer, also to the right of where a line ends. */
function cellAt(view: EditorView, event: MouseEvent): { line: number; column: number } {
  const offset = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
  const line = view.state.doc.lineAt(offset);
  const column = columnAt(line.text, offset - line.from, view.state.tabSize);
  const end = offset === line.to ? view.coordsAtPos(line.to) : null;
  const beyond = end ? Math.round((event.clientX - end.left) / view.defaultCharacterWidth) : 0;

  return { line: line.number - 1, column: column + Math.max(0, beyond) };
}

/** Marking a block with the mouse: with Alt held, with or without Shift. */
function markWithMouse(): Extension {
  let marked: Block | null = null;

  return [
    EditorView.mouseSelectionStyle.of((view, start) => {
      marked = null;
      if (!start.altKey || start.button !== 0 || start.detail > 1) return null;

      const anchor = cellAt(view, start);
      return {
        get(event) {
          const head = cellAt(view, event);
          const block: Block = {
            anchorLine: anchor.line,
            anchorColumn: anchor.column,
            headLine: head.line,
            headColumn: head.column,
          };
          const selection = selectionOf(view.state, block);
          marked = block;
          // Right of all lines the pointer moves on, but the ranges stay: then the editor sees
          // nothing new, and the block has to be told apart.
          if (selection.eq(view.state.selection)) {
            queueMicrotask(() => view.dispatch({ effects: setBlock.of(block) }));
          }
          return selection;
        },
        update: () => false,
      };
    }),
    EditorState.transactionExtender.of((transaction) =>
      marked !== null && transaction.isUserEvent('select.pointer')
        ? { effects: setBlock.of(marked) }
        : null,
    ),
  ];
}

/** So far the pointer has to go before a press is a drag. */
const DRAG_FROM = 4;
/** So near the edge of the editor a drag scrolls it. */
const SCROLL_EDGE = 24;

/** Dragging what is marked to another place. Not with the drag and drop of the browser: Tauri
 *  keeps that for files that are dropped onto the window. */
const dragMarked = ViewPlugin.fromClass(
  class {
    #stop: (() => void) | null = null;
    readonly view: EditorView;

    constructor(view: EditorView) {
      this.view = view;
    }

    destroy() {
      this.#stop?.();
    }

    /** Whether the press is on what is marked, and so may begin a drag. */
    begin(event: MouseEvent): boolean {
      const { view } = this;
      if (event.button !== 0 || event.detail > 1 || event.altKey || event.shiftKey) return false;
      const offset = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (offset === null) return false;

      const block = view.state.field(blockField);
      const { main, ranges } = view.state.selection;
      if (block) {
        const { top, bottom, left, right } = edgesOf(block);
        const cell = cellAt(view, event);
        const inside =
          left < right &&
          cell.line >= top &&
          cell.line <= bottom &&
          cell.column >= left &&
          cell.column <= right;
        if (!inside) return false;
      } else if (ranges.length > 1 || main.empty || offset < main.from || offset > main.to) {
        return false;
      }
      this.#follow(event, offset);
      return true;
    }

    #follow(start: MouseEvent, offset: number) {
      const { view } = this;
      const from = cellAt(view, start);
      let moving = false;

      const move = (event: MouseEvent) => {
        const far = Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY);
        if (!moving && far < DRAG_FROM) return;
        moving = true;
        const room = view.scrollDOM.getBoundingClientRect();
        if (event.clientY < room.top + SCROLL_EDGE) view.scrollDOM.scrollTop -= SCROLL_EDGE;
        if (event.clientY > room.bottom - SCROLL_EDGE) view.scrollDOM.scrollTop += SCROLL_EDGE;
        view.dispatch({ effects: setDrop.of(this.#landing(event, from)) });
      };
      const end = (event: MouseEvent) => {
        this.#stop?.();
        // A press that went nowhere is a click: the cursor goes there.
        if (!moving) view.dispatch({ selection: { anchor: offset }, userEvent: 'select.pointer' });
        else this.#drop(event, from);
        view.focus();
      };
      const cancel = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        this.#stop?.();
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', end);
      window.addEventListener('keydown', cancel, true);
      this.#stop = () => {
        this.#stop = null;
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', end);
        window.removeEventListener('keydown', cancel, true);
        view.dispatch({ effects: setDrop.of(null) });
      };
    }

    /** Where it would land, as it is seen now. */
    #landing(event: MouseEvent, from: { line: number; column: number }): Edges {
      const cell = cellAt(this.view, event);
      const block = this.view.state.field(blockField);
      if (!block) {
        return { top: cell.line, bottom: cell.line, left: cell.column, right: cell.column };
      }

      const edges = edgesOf(block);
      const top = Math.max(0, edges.top + cell.line - from.line);
      const left = Math.max(0, edges.left + cell.column - from.column);
      return {
        top,
        bottom: top + edges.bottom - edges.top,
        left,
        right: left + edges.right - edges.left,
      };
    }

    #drop(event: MouseEvent, from: { line: number; column: number }) {
      const { view } = this;
      const { state } = view;
      const copy = event.ctrlKey;
      const landing = this.#landing(event, from);
      const block = state.field(blockField);
      if (block) {
        const edges = edgesOf(block);
        const column = copy ? landing.left : dropColumn(edges, landing.top, landing.left);
        view.dispatch(moveTo(state, edges, landing.top, column, copy));
        return;
      }

      const { from: start, to: end } = state.selection.main;
      const at = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
      if (at >= start && at <= end) return;

      const text = state.sliceDoc(start, end);
      const changes = state.changes([
        ...(copy ? [] : [{ from: start, to: end }]),
        { from: at, insert: text },
      ]);
      const landed = changes.mapPos(at, -1);
      view.dispatch({
        changes,
        selection: { anchor: landed, head: landed + text.length },
        userEvent: 'move.drop',
      });
    }
  },
);

/** The place something that is dragged would land, drawn over the text. */
const dropLayer = layer({
  above: true,
  class: 'cm-drop',
  update: (update) => update.startState.field(dropField) !== update.state.field(dropField),
  markers(view) {
    const drop = view.state.field(dropField);
    if (!drop) return [];

    const room = view.scrollDOM.getBoundingClientRect();
    const left =
      view.contentDOM.getBoundingClientRect().left -
      room.left +
      view.scrollDOM.scrollLeft +
      parseFloat(
        getComputedStyle(view.contentDOM.querySelector('.cm-line') ?? view.dom).paddingLeft,
      );
    const lineTop = view.documentTop - room.top + view.scrollDOM.scrollTop;
    const width = view.defaultCharacterWidth;
    const height = view.defaultLineHeight;
    const last = view.state.doc.lines - 1;
    const base = view.lineBlockAt(view.state.doc.line(Math.min(drop.top, last) + 1).from).top;

    return [
      new RectangleMarker(
        'cm-drop-place',
        left + drop.left * width,
        lineTop + base + Math.max(0, drop.top - last) * height,
        Math.max(2, (drop.right - drop.left) * width),
        (drop.bottom - drop.top + 1) * height,
      ),
    ];
  },
});

/** What was copied last as a block: pasting it puts it in as one again. */
let copied: string[] = [];

function copyBlock(event: ClipboardEvent, view: EditorView, cut: boolean): boolean {
  const block = view.state.field(blockField);
  const edges = block ? edgesOf(block) : null;
  if (!edges || edges.left === edges.right || !event.clipboardData) return false;

  const lines = [];
  for (let number = edges.top; number <= edges.bottom; number += 1) {
    lines.push(view.state.doc.line(number + 1).text);
  }
  copied = textOf(lines, shifted(edges, edges.top), view.state.tabSize);
  event.clipboardData.setData('text/plain', copied.join('\n'));
  event.preventDefault();
  if (cut) deleteBlock(1)(view);
  return true;
}

export function blockEditing(): Extension {
  return [
    blockField,
    dropField,
    EditorState.allowMultipleSelections.of(true),
    markWithMouse(),
    dragMarked,
    dropLayer,
    Prec.highest([
      EditorView.inputHandler.of((view, _from, _to, text) => {
        if (view.composing || view.state.readOnly) return false;
        const typed = typeInBlock(view.state, text);
        if (typed) view.dispatch(typed);
        return typed !== null;
      }),
      EditorView.domEventHandlers({
        mousedown(event, view) {
          if (!view.plugin(dragMarked)?.begin(event)) return false;
          event.preventDefault();
          return true;
        },
        copy: (event, view) => copyBlock(event, view, false),
        cut: (event, view) => copyBlock(event, view, true),
        paste(event, view) {
          const text = event.clipboardData?.getData('text/plain').replaceAll('\r\n', '\n') ?? '';
          const typed = typeInBlock(view.state, text);
          const asBlock = copied.length > 1 && text === copied.join('\n');
          if (!typed && !asBlock) return false;

          event.preventDefault();
          view.dispatch(typed ?? pasteBlock(view.state, copied));
          return true;
        },
      }),
      keymap.of([
        { key: 'Backspace', run: deleteBlock(-1) },
        { key: 'Delete', run: deleteBlock(1) },
        { key: 'Tab', run: indentBlock(1), shift: indentBlock(-1) },
        { key: 'ArrowUp', run: stepBlock(-1, 0) },
        { key: 'ArrowDown', run: stepBlock(1, 0) },
        { key: 'ArrowLeft', run: stepBlock(0, -1) },
        { key: 'ArrowRight', run: stepBlock(0, 1) },
        { key: 'Mod-ArrowLeft', run: jumpWord(false, false), shift: jumpWord(false, true) },
        { key: 'Mod-ArrowRight', run: jumpWord(true, false), shift: jumpWord(true, true) },
        { key: 'Mod-Backspace', run: deleteWord(false) },
        { key: 'Mod-Delete', run: deleteWord(true) },
        { key: 'Alt-Shift-ArrowUp', run: extendBlock(-1, 0, true) },
        { key: 'Alt-Shift-ArrowDown', run: extendBlock(1, 0, true) },
        { key: 'Alt-Shift-ArrowLeft', run: extendBlock(0, -1, true) },
        { key: 'Alt-Shift-ArrowRight', run: extendBlock(0, 1, true) },
        { key: 'Shift-ArrowUp', run: extendBlock(-1, 0, false) },
        { key: 'Shift-ArrowDown', run: extendBlock(1, 0, false) },
        { key: 'Shift-ArrowLeft', run: extendBlock(0, -1, false) },
        { key: 'Shift-ArrowRight', run: extendBlock(0, 1, false) },
        { key: 'Mod-Alt-Shift-ArrowUp', run: moveBlockBy(-1, 0) },
        { key: 'Mod-Alt-Shift-ArrowDown', run: moveBlockBy(1, 0) },
        { key: 'Mod-Alt-Shift-ArrowLeft', run: moveBlockBy(0, -1) },
        { key: 'Mod-Alt-Shift-ArrowRight', run: moveBlockBy(0, 1) },
      ]),
    ]),
  ];
}
