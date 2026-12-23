// The text of one file in the editor: typing, undo, cursor and marks. Only this module and what
// it puts together (`blocks.ts`, `completions.ts`) know CodeMirror; the rest of the window
// talks to the class below.

import {
  acceptCompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  startCompletion,
} from '@codemirror/autocomplete';
import {
  copyLineDown,
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
} from '@codemirror/commands';
import { bracketMatching, indentUnit } from '@codemirror/language';
import {
  Annotation,
  EditorState,
  RangeSet,
  StateEffect,
  StateField,
  Transaction,
  type Extension,
  type Range,
} from '@codemirror/state';
import {
  Decoration,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  type Command,
  type DecorationSet,
} from '@codemirror/view';
import type { ChangedLines, CodeToken } from '../bridge';
import { blockEditing } from './blocks';
import { colouredParts } from './colours';
import { completing, offsetOf, type CompletionSource } from './completions';
import type { Indent } from './indent';

/** Lines of the text, the first and the last one, counted from 1. */
export interface Lines {
  from: number;
  to: number;
}

/** A place in the text; both count from 0. */
export interface Place {
  line: number;
  column: number;
}

export interface BufferOptions {
  text: string;
  language: string;
  indent: Indent;
  /** What the text is called for screen readers. */
  label: string;
  completions: CompletionSource;
  /** The user asks for suggestions by hand. */
  onSuggest: () => void;
  /** The user changed the text. */
  onTyped: (text: string) => void;
  /** The text, the cursor or what is selected changed. */
  onMoved: () => void;
  /** Strg with a click on a place, and where in the window it was. */
  onJump: (place: Place, x: number, y: number) => void;
}

/** How long after the last change the colours are found anew. Until then they move along. */
const COLOURS_AFTER_MS = 120;
/** More places are not marked: a single letter in a large file would only slow it down. */
const MOST_HITS = 5000;

/** The text came from the core, not from the user. */
const fromCore = Annotation.define<boolean>();

/** Marks in the text that move along with it until others are set. */
function marks() {
  const set = StateEffect.define<DecorationSet>();
  const field = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(present, transaction) {
      for (const effect of transaction.effects) if (effect.is(set)) return effect.value;
      return transaction.docChanged ? present.map(transaction.changes) : present;
    },
    provide: (own) => EditorView.decorations.from(own),
  });
  return { set, field };
}

const colours = marks();
const names = marks();
const changes = marks();
const hits = marks();

interface Span {
  from: number;
  to: number;
  insert: string;
}

/** Leaves out of a change what is the same at its beginning and its end. */
function trimmed(old: string, { from, to, insert }: Span): Span {
  const shorter = Math.min(to - from, insert.length);
  let start = 0;
  while (start < shorter && old[from + start] === insert[start]) start += 1;
  let end = 0;
  while (end < shorter - start && old[to - 1 - end] === insert[insert.length - 1 - end]) end += 1;

  return { from: from + start, to: to - end, insert: insert.slice(start, insert.length - end) };
}

/** Where each line of a text begins, and where the text ends. */
function lineStarts(text: string): number[] {
  const starts = [0];
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  if (starts.at(-1) !== text.length) starts.push(text.length);

  return starts;
}

/** What to change in `old` to get `text`, line by line if `lines` says which. */
function spansTo(old: string, text: string, lines: ChangedLines[]): Span[] {
  const [before, after] = [lineStarts(old), lineStarts(text)];
  const spans = lines.map(({ oldFrom, oldTo, newFrom, newTo }) => ({
    from: before[oldFrom] ?? old.length,
    to: before[oldTo] ?? old.length,
    insert: text.slice(after[newFrom] ?? text.length, after[newTo] ?? text.length),
  }));

  // The lines count on the text the core knew: here the user may be further on.
  let result = '';
  let at = 0;
  for (const { from, to, insert } of spans) {
    result += old.slice(at, from) + insert;
    at = to;
  }
  const whole = { from: 0, to: old.length, insert: text };
  return (result + old.slice(at) === text ? spans : [whole]).map((span) => trimmed(old, span));
}

/** Tab goes to the next step at the cursor; with something selected it indents the lines. */
const insertIndent: Command = (view) => {
  const { state } = view;
  if (state.selection.ranges.some((range) => !range.empty)) return indentMore(view);

  const unit = state.facet(indentUnit);
  view.dispatch(
    state.changeByRange((range) => {
      const column = range.head - state.doc.lineAt(range.head).from;
      const insert = unit === '\t' ? unit : ' '.repeat(unit.length - (column % unit.length));

      return {
        changes: { from: range.head, insert },
        range: range.map(state.changes({ from: range.head, insert }), 1),
      };
    }),
    { userEvent: 'input', scrollIntoView: true },
  );
  return true;
};

export class CodeBuffer {
  readonly #view: EditorView;
  readonly #options: BufferOptions;
  #colouring: ReturnType<typeof setTimeout> | undefined;
  #hits: { from: number; to: number }[] = [];

  constructor(options: BufferOptions) {
    this.#options = options;
    this.#view = new EditorView({
      state: EditorState.create({ doc: options.text, extensions: this.#extensions() }),
    });
    this.#colour();
  }

  get dom(): HTMLElement {
    return this.#view.dom;
  }

  /** The element that scrolls. */
  get scroller(): HTMLElement {
    return this.#view.scrollDOM;
  }

  get text(): string {
    return this.#view.state.doc.toString();
  }

  get place(): Place {
    const { doc, selection } = this.#view.state;
    const line = doc.lineAt(selection.main.head);

    return { line: line.number - 1, column: selection.main.head - line.from };
  }

  /** How many characters are selected. */
  get selected(): number {
    return this.#view.state.selection.ranges.reduce((sum, { from, to }) => sum + to - from, 0);
  }

  /** What is selected within one line, to search for it. */
  get selectedText(): string {
    const { from, to } = this.#view.state.selection.main;
    const text = this.#view.state.sliceDoc(from, to);
    return text.includes('\n') ? '' : text;
  }

  destroy(): void {
    clearTimeout(this.#colouring);
    this.#view.destroy();
  }

  focus(): void {
    this.#view.focus();
  }

  /** Shows what could stand at the cursor. */
  suggest(): void {
    startCompletion(this.#view);
  }

  /** The view was out of sight or has another size: it looks anew at how much room it has. */
  measure(): void {
    this.#view.requestMeasure();
  }

  /** Puts the cursor to a place and brings it into sight. */
  goTo({ line, column }: Place): void {
    const at = offsetOf(this.#view.state.doc, line, column);
    this.#view.dispatch({
      selection: { anchor: at },
      effects: EditorView.scrollIntoView(at, { y: 'center' }),
    });
  }

  /**
   * Puts another text in, of which `lines` says what is different. The cursor, the marks and
   * all that is the same stay.
   */
  replace(text: string, lines: ChangedLines[] = []): void {
    const now = this.text;
    if (now === text) return;

    this.#view.dispatch({
      changes: spansTo(now, text, lines),
      // The way back is the bar's: undo is for what the user typed.
      annotations: [fromCore.of(true), Transaction.addToHistory.of(false)],
    });
  }

  /** Marks more lines, beside those that are marked. */
  addChanges(lines: Lines[]): void {
    const all: Lines[] = [];
    for (const one of [...this.changes, ...lines].sort((a, b) => a.from - b.from)) {
      const last = all.at(-1);
      if (last && one.from <= last.to) last.to = Math.max(last.to, one.to);
      else all.push({ ...one });
    }
    this.markChanges(all);
  }

  /** Marks the lines someone changed. They keep their marks while the text around them moves. */
  markChanges(lines: Lines[]): void {
    const { doc } = this.#view.state;
    const ranges: Range<Decoration>[] = lines.flatMap(({ from, to }) =>
      Array.from({ length: Math.max(0, Math.min(to, doc.lines) - from + 1) }, (_, index) =>
        Decoration.line({
          class: index === 0 ? 'changed first' : 'changed',
        }).range(doc.line(from + index).from),
      ),
    );
    this.#view.dispatch({ effects: changes.set.of(Decoration.set(ranges, true)) });
  }

  /** Where the marked lines are now, each change by its first and last line. */
  get changes(): Lines[] {
    const { doc } = this.#view.state;
    const found: Lines[] = [];
    this.#view.state.field(changes.field).between(0, doc.length, (at, _to, mark) => {
      const line = doc.lineAt(at).number;
      const last = found.at(-1);
      if (last && !String(mark.spec.class).includes('first')) last.to = line;
      else found.push({ from: line, to: line });
    });
    return found;
  }

  /** Marks every place of a text, whatever its capitals, and says how many there are. */
  find(query: string): number {
    this.#hits = [];
    const wanted = query.trim() === '' ? '' : query.toLowerCase();
    const text = this.text.toLowerCase();
    // Some capitals are two small letters; then the places would not fit the text.
    if (wanted !== '' && text.length === this.#view.state.doc.length) {
      for (let at = text.indexOf(wanted); at !== -1; at = text.indexOf(wanted, at)) {
        this.#hits.push({ from: at, to: at + wanted.length });
        at += wanted.length;
        if (this.#hits.length === MOST_HITS) break;
      }
    }
    this.#drawHits(-1);
    return this.#hits.length;
  }

  /** The number of the first hit at or after the cursor. */
  get nextHit(): number {
    const { from } = this.#view.state.selection.main;
    const at = this.#hits.findIndex((hit) => hit.from >= from);
    return Math.max(0, at);
  }

  /** Shows one of the hits as the current one and brings it into sight. */
  showHit(index: number): void {
    const hit = this.#hits[index];
    if (!hit) return;
    this.#drawHits(index);
    this.#view.dispatch({
      selection: { anchor: hit.from, head: hit.to },
      effects: EditorView.scrollIntoView(hit.from, { y: 'center' }),
    });
  }

  /** The lines the hits stand in, for the ruler. */
  get hitLines(): number[] {
    const { doc } = this.#view.state;
    return this.#hits.map(({ from }) => doc.lineAt(Math.min(from, doc.length)).number);
  }

  /** Where lines are drawn in what scrolls, in pixels. */
  roomOf({ from, to }: Lines): { top: number; height: number } {
    const { doc } = this.#view.state;
    const block = (line: number) =>
      this.#view.lineBlockAt(doc.line(Math.max(1, Math.min(line, doc.lines))).from);
    const { top } = block(from);

    return { top: top + this.#view.documentPadding.top, height: block(to).bottom - top };
  }

  /** The colours a language server gives the names. */
  setTokens(tokens: CodeToken[]): void {
    const { doc } = this.#view.state;
    const ranges = tokens.flatMap(({ line, column, length, kind, deprecated }) => {
      const from = offsetOf(doc, line, column);
      const to = offsetOf(doc, line, column + length);
      const name = `token ${kind}${deprecated ? ' deprecated' : ''}`;
      return to > from ? [Decoration.mark({ class: name }).range(from, to)] : [];
    });
    this.#view.dispatch({ effects: names.set.of(Decoration.set(ranges, true)) });
  }

  #drawHits(current: number): void {
    const ranges = this.#hits.map(({ from, to }, index) =>
      Decoration.mark({ class: index === current ? 'hit current' : 'hit' }).range(from, to),
    );
    this.#view.dispatch({ effects: hits.set.of(RangeSet.of(ranges)) });
  }

  #colour(): void {
    const ranges = colouredParts(this.text, this.#options.language).map(({ from, to, name }) =>
      Decoration.mark({ class: name }).range(from, to),
    );
    this.#view.dispatch({ effects: colours.set.of(Decoration.set(ranges, true)) });
  }

  #extensions(): Extension {
    const { completions, indent, label, language, onTyped, onMoved, onJump, onSuggest } =
      this.#options;

    return [
      // The core gives and gets lines that end with `\n`; any other sign stays as it is.
      EditorState.lineSeparator.of('\n'),
      EditorView.clipboardInputFilter.of((text) => text.replace(/\r\n?/g, '\n')),
      EditorState.tabSize.of(indent.width),
      indentUnit.of(indent.tabs ? '\t' : ' '.repeat(indent.width)),
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      drawSelection(),
      dropCursor(),
      blockEditing(),
      bracketMatching(),
      closeBrackets(),
      completing(completions),
      // The last one lies innermost: the names of a language server win over highlight.js.
      [changes.field, hits.field, names.field, colours.field],
      language === 'markdown' ? EditorView.lineWrapping : [],
      EditorView.editorAttributes.of({ class: `syntax ${language}` }),
      EditorView.contentAttributes.of({ 'aria-label': label }),
      keymap.of([
        { key: 'Tab', run: acceptCompletion },
        { key: 'Tab', run: insertIndent, shift: indentLess },
        { key: 'Mod-d', run: copyLineDown, preventDefault: true },
        ...closeBracketsKeymap,
        ...completionKeymap,
        // Strg with the space bar starts dictating, wherever the cursor is.
        { key: 'Ctrl-Shift-Space', run: () => (onSuggest(), true) },
        ...historyKeymap,
        ...defaultKeymap,
      ]),
      EditorView.domEventHandlers({
        mousedown: (event, view) => {
          const plain = event.button === 0 && event.ctrlKey && !event.altKey && !event.shiftKey;
          const at = plain ? view.posAtCoords({ x: event.clientX, y: event.clientY }) : null;
          if (at === null) return false;

          event.preventDefault();
          const line = view.state.doc.lineAt(at);
          onJump({ line: line.number - 1, column: at - line.from }, event.clientX, event.clientY);
          return true;
        },
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          clearTimeout(this.#colouring);
          this.#colouring = setTimeout(() => this.#colour(), COLOURS_AFTER_MS);
          const typed = update.transactions.some(
            (transaction) => transaction.docChanged && !transaction.annotation(fromCore),
          );
          if (typed) onTyped(update.state.doc.toString());
        }
        if (update.docChanged || update.selectionSet) onMoved();
      }),
    ];
  }
}
