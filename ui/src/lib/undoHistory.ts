// What Ctrl+Z takes back in the field to write in, and what Ctrl+Shift+Z brings again (spec
// 0004, Z1 to Z6). The browser keeps such a history only for what is typed and loses it as
// soon as Tower puts a text into the field, so Tower keeps its own, one per session.

/** A text to show, and where the caret stands in it: behind what changed. */
export interface UndoStep {
  text: string;
  caret: number;
}

interface Line {
  text: string;
  past: string[];
  future: string[];
  /** What is being typed or deleted letter by letter, as long as it goes on. */
  run: Run | null;
}

interface Run {
  kind: 'typed' | 'deleted';
  at: number;
  time: number;
}

/** So many steps are kept. */
const MOST_STEPS = 200;
/** After a pause this long, in milliseconds, what is typed is a step of its own. */
const PAUSE_MS = 1000;

const BLANK = /\s/;

export class UndoHistory {
  #lines = new Map<string, Line>();
  readonly #now: () => number;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  /** Takes in the text as it is now, however it came to be. Letters typed on end are one step. */
  note(id: string, text: string): void {
    const line = this.#lines.get(id);
    if (line === undefined) {
      this.#lines.set(id, { text, past: [], future: [], run: null });
      return;
    }
    if (line.text === text) return;

    const run = runOf(line.text, text, this.#now());
    if (run === null || line.run === null || !goesOn(line.run, run, text)) {
      line.past.push(line.text);
      if (line.past.length > MOST_STEPS) line.past.shift();
    }
    line.future = [];
    line.run = run;
    line.text = text;
  }

  /** One step back, or `null` if there is none. */
  undo(id: string): UndoStep | null {
    return this.#step(id, 'past', 'future');
  }

  /** Brings again what was taken back last, or `null` if there is nothing. */
  redo(id: string): UndoStep | null {
    return this.#step(id, 'future', 'past');
  }

  /** The text is gone for good, e.g. because it was sent. */
  forget(id: string): void {
    this.#lines.delete(id);
  }

  #step(id: string, from: 'past' | 'future', to: 'past' | 'future'): UndoStep | null {
    const line = this.#lines.get(id);
    const text = line?.[from].pop();
    if (line === undefined || text === undefined) return null;

    const { at, added } = changeBetween(line.text, text);
    line[to].push(line.text);
    line.run = null;
    line.text = text;

    return { text, caret: at + added };
  }
}

/** Where two texts differ, and how much went and came there. */
function changeBetween(before: string, after: string) {
  const shorter = Math.min(before.length, after.length);
  let at = 0;
  while (at < shorter && before[at] === after[at]) at += 1;

  let same = 0;
  while (
    same < shorter - at &&
    before[before.length - 1 - same] === after[after.length - 1 - same]
  ) {
    same += 1;
  }

  return { at, removed: before.length - at - same, added: after.length - at - same };
}

/** The change as a typed or deleted letter, or `null` if it is more than that. */
function runOf(before: string, after: string, time: number): Run | null {
  const { at, removed, added } = changeBetween(before, after);
  if (removed === 0 && added === 1) return { kind: 'typed', at, time };
  if (removed === 1 && added === 0) return { kind: 'deleted', at, time };

  return null;
}

/** Whether the letter belongs to the same step as the one before it. A new word does not. */
function goesOn(last: Run, next: Run, text: string): boolean {
  if (last.kind !== next.kind || next.time - last.time > PAUSE_MS) return false;
  // Backspace goes to the left, Delete stays in its place.
  if (next.kind === 'deleted') return next.at === last.at - 1 || next.at === last.at;

  const beginsWord = BLANK.test(text.charAt(next.at - 1)) && !BLANK.test(text.charAt(next.at));
  return next.at === last.at + 1 && !beginsWord;
}
