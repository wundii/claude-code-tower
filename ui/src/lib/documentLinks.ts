// The pages and PDFs an answer names (spec 0042): the Markdown below asks whether a name is
// a file that is there, and opens it. Where nothing is provided, a name stays what it was.

import { getContext, setContext } from 'svelte';
import type { Bridge, TextDocument } from './bridge';

/** What the conversation can ask about a name, and how it opens what it found. */
export interface DocumentLinks {
  /** The document of this name, `null` if there is no such file. */
  find(name: string): Promise<TextDocument | null>;
  open(document: TextDocument): void;
  /** What a click does, for a screen reader and as the tooltip. */
  label(document: TextDocument): string;
}

type Answer = (document: TextDocument | null) => void;

/**
 * Asks the core for the documents of names. The names of one moment (an answer that is
 * drawn names several) go to the core together, one question per folder. Nothing is kept:
 * a file may come or go between two questions.
 */
export class DocumentFinder {
  readonly #bridge: Pick<Bridge, 'findTextDocuments'>;
  /** Who waits for which name, by the folder the names are looked for in. */
  #waiting = new Map<string | null, Map<string, Answer[]>>();

  constructor(bridge: Pick<Bridge, 'findTextDocuments'>) {
    this.#bridge = bridge;
  }

  /** The document `name` leads to, looked for in `folder` if it has no root. */
  find(folder: string | null, name: string): Promise<TextDocument | null> {
    return new Promise((answer) => {
      if (this.#waiting.size === 0) queueMicrotask(() => this.#ask());

      const names = this.#waiting.get(folder) ?? new Map<string, Answer[]>();
      names.set(name, [...(names.get(name) ?? []), answer]);
      this.#waiting.set(folder, names);
    });
  }

  #ask(): void {
    const waiting = this.#waiting;
    this.#waiting = new Map();

    for (const [folder, names] of waiting) {
      void this.#bridge
        .findTextDocuments(folder, [...names.keys()])
        .catch((): TextDocument[] => [])
        .then((found) => {
          for (const [name, answers] of names) {
            const document = found.find((one) => one.name === name) ?? null;
            for (const answer of answers) answer(document);
          }
        });
    }
  }
}

/** Where the links are kept for the Markdown below; tests hand them in under it. */
export const DOCUMENT_LINKS = Symbol('document-links');

/** Lets the Markdown below open the pages and PDFs it names. */
export function provideDocumentLinks(links: DocumentLinks): void {
  setContext(DOCUMENT_LINKS, links);
}

export function documentLinks(): DocumentLinks | undefined {
  return getContext<DocumentLinks | undefined>(DOCUMENT_LINKS);
}
