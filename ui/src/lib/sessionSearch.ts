// The search in the conversation of the shown session: which of its entries hold the text
// the user typed. It only narrows what the console already shows; the search over all
// sessions is done by the core.

import type { BashChanges, ChangedFile, Entry } from './bridge';
import { diffLines } from './diffLines';
import { pathInProject } from './timelineKinds';

/**
 * What of the conversation is searched: all of it, only what the user wrote, or only
 * Claude's questions with the answers the user gave.
 */
export type SearchLens = 'all' | 'prompts' | 'questions';

export const SEARCH_LENSES: SearchLens[] = ['all', 'prompts', 'questions'];

/** The text of a set of questions: each question with its options and its answer. */
function questionText(entry: Extract<Entry, { kind: 'question' }>): string {
  const questions = entry.questions.flatMap((question) => [
    question.header,
    question.question,
    ...question.options.flatMap((option) => [option.label, option.description]),
  ]);
  const answers = entry.answer.kind === 'given' ? entry.answer.answers : [];

  return [...questions, ...answers].join('\n');
}

/** The lines of a changed file as they are drawn, without the signs of the diff. */
export function changedLines(file: ChangedFile): string[] {
  if (!file.diff) return [];

  const rows = diffLines(file.diff)?.rows;
  if (rows === undefined) return file.diff.split('\n');

  return rows.flatMap((row) => (row.kind === 'section' ? [] : [row.text]));
}

/** Taking diffs apart for each typed letter would be slow in a long conversation. */
const changesTexts = new WeakMap<BashChanges, string>();

/** The text of the files that changed while a Bash command ran. */
function changesText(changes: BashChanges, projectPath: string): string {
  let text = changesTexts.get(changes);
  if (text === undefined) {
    text = changes.files
      .flatMap((file) => [pathInProject(file.path, projectPath), ...changedLines(file)])
      .join('\n');
    changesTexts.set(changes, text);
  }

  return text;
}

/**
 * The text of an entry the lens looks at, or `null` if the lens leaves the entry out. With the
 * path of the project this includes the files that Bash commands changed.
 */
export function searchedText(
  entry: Entry,
  lens: SearchLens,
  changesIn: string | null = null,
): string | null {
  if (entry.kind === 'question') return lens === 'prompts' ? null : questionText(entry);
  if (entry.kind === 'user') return lens === 'questions' ? null : entry.text;
  if (lens !== 'all') return null;

  switch (entry.kind) {
    case 'assistant':
      return entry.text;
    case 'tool':
      return changesIn !== null && entry.changes
        ? `${entry.name} ${entry.summary}\n${changesText(entry.changes, changesIn)}`
        : `${entry.name} ${entry.summary}`;
    case 'permission':
      return `${entry.tool} ${entry.summary}`;
    default:
      return null;
  }
}

/**
 * The places in the conversation of the entries that hold the text, from the first to the
 * last. Case does not matter. An empty text finds nothing. `changesIn` is the path of the
 * project if the files that Bash commands changed are shown.
 */
export function findMatches(
  entries: Entry[],
  query: string,
  lens: SearchLens,
  changesIn: string | null = null,
): number[] {
  const wanted = query.toLowerCase();
  if (wanted.trim() === '') return [];

  return entries.flatMap((entry, index) => {
    const text = searchedText(entry, lens, changesIn);

    return text !== null && text.toLowerCase().includes(wanted) ? [index] : [];
  });
}

/** The hit after (`1`) or before (`-1`) the one at `position`. After the last comes the first. */
export function stepped(position: number, total: number, by: 1 | -1): number {
  if (total === 0) return 0;

  return (position + by + total) % total;
}

/** A text with every run of spaces and line breaks as one space. */
function onOneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Which of the hits holds this excerpt, as the search over all sessions gives it: text on
 * one line, with `…` where it was cut. `null` if none does.
 */
export function matchWithExcerpt(
  entries: Entry[],
  matches: number[],
  excerpt: string,
): number | null {
  // The excerpt is cut out of the text as it was written: here case does matter.
  const wanted = onOneLine(excerpt.replace(/^…|…$/g, ''));
  if (wanted === '') return null;

  const position = matches.findIndex((index) => {
    const entry = entries[index];
    const text = entry ? searchedText(entry, 'all') : null;

    return text !== null && onOneLine(text).includes(wanted);
  });

  return position === -1 ? null : position;
}
