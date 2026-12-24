// How Claude's questions and their answers read (spec 0047): the name of an option without what
// Claude hangs on it, and which options an answer names.

import type { Question } from './bridge';

/** What Claude writes behind the name of the option it would take. */
const RECOMMENDED = /\s*\((?:recommended|empfohlen)\)\s*$/i;

export function isRecommended(label: string): boolean {
  return RECOMMENDED.test(label);
}

/** The name of an option as it is shown. What goes to Claude is always the whole label. */
export function optionName(label: string): string {
  return label.replace(RECOMMENDED, '');
}

export interface ReadAnswer {
  /** The labels of the options that were picked. */
  labels: string[];
  /** What the user wrote, or an empty text. */
  own: string;
}

const SEPARATOR = ', ';

/** Reads an answer: the options come first, then the user's own words. */
export function readAnswer(question: Question, answer: string): ReadAnswer {
  const labels: string[] = [];
  // A long label first: a shorter one may be how it begins.
  let known = question.options
    .map((option) => option.label)
    .sort((one, other) => other.length - one.length);
  let rest = answer;

  while (rest !== '') {
    const text = rest;
    const label = known.find((name) => text === name || text.startsWith(name + SEPARATOR));
    if (label === undefined) break;
    // With one answer allowed there is nothing behind it: this is a sentence of the user's.
    if (!question.multiSelect && text !== label) break;

    labels.push(label);
    known = known.filter((name) => name !== label);
    rest = text.slice(label.length + SEPARATOR.length);
  }

  return { labels, own: rest };
}

/** The answer as one line, with the names of the options as they are shown. */
export function answerText(question: Question, answer: string): string {
  const { labels, own } = readAnswer(question, answer);

  return [...labels.map(optionName), own].filter((part) => part !== '').join(SEPARATOR);
}
