// What the user has picked so far for a set of Claude's questions (spec 0047). It outlives the
// stage: who reads the conversation or looks at another session finds everything as it was.

import type { Question } from './bridge';

export class QuestionDraft {
  readonly questions: Question[];
  /** The question that is shown. */
  current = $state(0);
  /** The user reads the conversation instead. */
  away = $state(false);
  /** The answers are on their way to Claude. */
  sending = $state(false);
  #picked = $state<string[][]>([]);
  #own = $state<string[]>([]);

  constructor(questions: Question[]) {
    this.questions = questions;
    this.#picked = questions.map(() => []);
    this.#own = questions.map(() => '');
  }

  own(index: number): string {
    return this.#own[index] ?? '';
  }

  write(index: number, text: string) {
    this.#own[index] = text;
  }

  /** Whether the option is part of the answer. Own words take the place of a single one. */
  has(index: number, label: string): boolean {
    const replaced = !this.questions[index]?.multiSelect && this.own(index).trim() !== '';

    return !replaced && (this.#picked[index] ?? []).includes(label);
  }

  /** Picks the one option, or switches one of several on or off. */
  pick(index: number, label: string) {
    if (!this.questions[index]?.multiSelect) {
      this.#picked[index] = [label];
      this.#own[index] = '';
      return;
    }

    const labels = this.#picked[index] ?? [];
    this.#picked[index] = labels.includes(label)
      ? labels.filter((known) => known !== label)
      : [...labels, label];
  }

  /** What goes to Claude per question: the picked options, then the user's own words. */
  get result(): string[][] {
    return this.questions.map((question, index) => {
      const words = this.own(index).trim();
      const labels = this.#picked[index] ?? [];
      if (words === '') return [...labels];
      return question.multiSelect ? [...labels, words] : [words];
    });
  }

  answered(index: number): boolean {
    return (this.result[index] ?? []).length > 0;
  }

  /** The next question without an answer, after the last one from the start. */
  get nextOpen(): number | null {
    const count = this.questions.length;
    for (let step = 1; step <= count; step++) {
      const index = (this.current + step) % count;
      if (!this.answered(index)) return index;
    }
    return null;
  }

  /** Nothing is left to answer but the question that is shown. */
  get last(): boolean {
    return this.questions.every((_, index) => index === this.current || this.answered(index));
  }
}
