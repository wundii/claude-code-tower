// What is wrong in the text, as the language server says it (spec 0045, P1 to P5): underlined
// where it stands, with its words under the mouse. The places move along while the user types,
// until the server is asked anew.

import { StateEffect, StateField, type Extension, type Text } from '@codemirror/state';
import { Decoration, EditorView, hoverTooltip, type DecorationSet } from '@codemirror/view';
import type { CodeProblem } from '../bridge';
import { offsetOf } from './completions';

/** A problem with its place in the text. */
export interface PlacedProblem {
  from: number;
  to: number;
  kind: CodeProblem['kind'];
  text: string;
}

const setProblems = StateEffect.define<PlacedProblem[]>();

const problemField = StateField.define<PlacedProblem[]>({
  create: () => [],
  update(present, transaction) {
    for (const effect of transaction.effects) if (effect.is(setProblems)) return effect.value;
    if (!transaction.docChanged || present.length === 0) return present;

    const { changes } = transaction;
    return present
      .map((one) => ({
        ...one,
        from: changes.mapPos(one.from, 1),
        to: changes.mapPos(one.to, -1),
      }))
      .filter(({ from, to }) => from < to);
  },
  provide: (own) => EditorView.decorations.from(own, underlined),
});

function underlined(problems: PlacedProblem[]): DecorationSet {
  return Decoration.set(
    problems.map(({ from, to, kind }) =>
      Decoration.mark({ class: `problem ${kind}` }).range(from, to),
    ),
    true,
  );
}

/** Where a problem is drawn. Some have no width: then it is the sign there, the one before
 *  it, or the line above if there is nothing at all. */
function placeOf(doc: Text, { range }: CodeProblem): { from: number; to: number } | null {
  const from = offsetOf(doc, range.fromLine, range.fromColumn);
  const to = offsetOf(doc, range.toLine, range.toColumn);
  if (from < to) return { from, to };

  const line = doc.lineAt(from);
  if (from < line.to) return { from, to: from + 1 };
  if (from > line.from) return { from: from - 1, to: from };
  for (let number = line.number - 1; number > 0; number -= 1) {
    const above = doc.line(number);
    if (above.length > 0) return { from: above.to - 1, to: above.to };
  }
  return null;
}

/** A transaction that shows these problems in place of the ones before. */
export function showProblems(doc: Text, problems: CodeProblem[]) {
  const placed = problems.flatMap((problem) => {
    const place = placeOf(doc, problem);
    return place ? [{ ...place, kind: problem.kind, text: problem.text }] : [];
  });
  return { effects: setProblems.of(placed) };
}

export function problemsOf(view: EditorView): PlacedProblem[] {
  return view.state.field(problemField);
}

/** The words of the problems at a place. They come from the server and are plain text. */
function wordsAt(view: EditorView, at: number) {
  const here = problemsOf(view).filter(({ from, to }) => from <= at && at <= to);
  if (here.length === 0) return null;

  return {
    pos: Math.min(...here.map(({ from }) => from)),
    end: Math.max(...here.map(({ to }) => to)),
    create: () => {
      const dom = document.createElement('div');
      dom.className = 'cm-problems';
      for (const { kind, text } of here) {
        const line = document.createElement('p');
        line.className = kind;
        line.textContent = text;
        dom.append(line);
      }
      return { dom };
    },
  };
}

export function problemMarks(): Extension {
  return [problemField, hoverTooltip(wordsAt)];
}
