// What could stand at the cursor, as the language server says it, in the list of CodeMirror
// (spec 0045, V1 to V3).

import {
  autocompletion,
  snippet,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import type { Extension, Text } from '@codemirror/state';
import type {
  CodeCompletion,
  CodeCompletionInfo,
  CodeCompletions,
  CodeEdit,
  CodeRange,
} from '../bridge';
import { fromLspSnippet } from './lspSnippet';

/** Who knows what could stand somewhere. */
export interface CompletionSource {
  /** Nobody is asked while the user only types, unless there is someone to answer. */
  ready: () => boolean;
  completions(text: string, line: number, column: number): Promise<CodeCompletions>;
  info(raw: string): Promise<CodeCompletionInfo>;
  /** Draws Markdown into an element and answers how to take it away again. */
  draw(target: HTMLElement, text: string): () => void;
}

interface Change {
  from: number;
  to: number;
  insert: string;
}

/** The name before the cursor, which a completion replaces if it does not say what else. */
const NAME = /\$?[\w\u0080-\uffff]*/;
/** While only this is added, the list is narrowed down without asking again. */
const SAME_NAME = /^\$?[\w\\\u0080-\uffff]*$/;
/** After these signs something belongs, even before the first letter of it. */
const ASKS = /(->|::|\\|\.)$/;
const NO_INFO: CodeCompletionInfo = { text: '', edits: [] };
const NOTHING: CodeCompletions = { items: [], incomplete: false };

/** The nearest place in the text: an answer may come after the user typed on. */
export function offsetOf(doc: Text, line: number, column: number): number {
  if (line >= doc.lines) return doc.length;

  const { from, to } = doc.line(line + 1);
  return Math.min(from + column, to);
}

function stretchOf(doc: Text, range: CodeRange): { from: number; to: number } {
  const from = offsetOf(doc, range.fromLine, range.fromColumn);

  return { from, to: Math.max(from, offsetOf(doc, range.toLine, range.toColumn)) };
}

function changesOf(doc: Text, edits: CodeEdit[]): Change[] {
  return edits.map((edit) => ({ ...stretchOf(doc, edit.range), insert: edit.text }));
}

export function completing(source: CompletionSource): Extension {
  return autocompletion({
    override: [(context) => complete(source, context)],
    icons: false,
    optionClass: ({ type }) => `kind-${type ?? 'other'}`,
  });
}

async function complete(
  source: CompletionSource,
  context: CompletionContext,
): Promise<CompletionResult | null> {
  // A suggestion would only go in at one of several cursors.
  if (context.state.selection.ranges.length > 1) return null;

  const word = context.matchBefore(NAME);
  const before = context.state.sliceDoc(Math.max(0, context.pos - 2), context.pos);
  const named = word !== null && word.to > word.from;
  if (!context.explicit && !(source.ready() && (named || ASKS.test(before)))) return null;

  const { doc } = context.state;
  const line = doc.lineAt(context.pos);
  const { items, incomplete } = await source
    .completions(doc.toString(), line.number - 1, context.pos - line.from)
    .catch(() => NOTHING);
  const [first] = items;
  if (context.aborted || !first) return null;

  const own = first.range ? stretchOf(doc, first.range).from : null;
  return {
    from: own !== null && own <= context.pos ? own : (word?.from ?? context.pos),
    validFor: incomplete ? undefined : SAME_NAME,
    // What is typed stands out in a label that says more, too.
    getMatch: ({ label, displayLabel }, matched) =>
      matched && displayLabel?.startsWith(label) ? matched : [],
    options: items.map((one, index) => option(source, one, index)),
  };
}

function option(source: CompletionSource, one: CodeCompletion, index: number): Completion {
  let asked: Promise<CodeCompletionInfo> | null = null;
  const info = () => (asked ??= source.info(one.raw).catch(() => NO_INFO));

  return {
    label: one.filter,
    displayLabel: one.label === one.filter ? undefined : one.label,
    detail: one.detail,
    type: one.kind,
    // The server knows best; only what fits much better may overtake.
    boost: -Math.min(index, 99) / 10,
    info: async () => {
      const { text } = await info();
      if (text.trim() === '') return null;

      const dom = document.createElement('div');
      return { dom, destroy: source.draw(dom, text) };
    },
    apply: (view, _completion, from, to) => {
      const before = view.state.doc;
      // What else the completion changes, like a missing import, comes first: the place of
      // the completion then moves along.
      const extra = view.state.changes(
        changesOf(before, one.edits).filter((edit) => edit.to <= from || edit.from >= to),
      );
      if (!extra.empty) view.dispatch({ changes: extra, userEvent: 'input.complete' });
      const start = extra.mapPos(from, 1);
      const end = extra.mapPos(to, 1);
      if (one.snippet) {
        snippet(fromLspSnippet(one.insert))(view, null, start, end);
      } else {
        view.dispatch({
          changes: { from: start, to: end, insert: one.insert },
          selection: { anchor: start + one.insert.length },
          userEvent: 'input.complete',
        });
      }
      if (one.edits.length > 0) return;

      // Some servers tell of the import only when asked about this one.
      const above = before.sliceString(0, from);
      void info().then(({ edits }) => {
        // The user may type on meanwhile. What stands above has to be as the server knows it.
        if (edits.length === 0 || view.state.sliceDoc(0, from) !== above) return;
        const changes = changesOf(before, edits).filter((edit) => edit.to <= from);
        view.dispatch({ changes, userEvent: 'input.complete' });
      });
    },
  };
}
