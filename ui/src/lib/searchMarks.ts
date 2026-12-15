// Marks the hits of the search in the drawn conversation: the entry of the current hit gets
// an attribute the styles pick up, and the found text itself is painted with the browser's
// highlights, which leave the elements as they are. A browser without highlights still
// marks the entry.

/** The attribute on the element of the current hit's entry. */
export const HIT_ATTRIBUTE = 'data-search-hit';

/** The names of the highlights, as the styles know them (`::highlight(…)`). */
const ALL_HITS = 'tower-search';
const CURRENT_HIT = 'tower-search-current';

/** What this module uses of the browser's highlights. Not every browser has them. */
type Highlights = {
  set(name: string, highlight: unknown): void;
  delete(name: string): void;
};

function highlights(): { registry: Highlights; make: (ranges: Range[]) => unknown } | null {
  const registry = (globalThis.CSS as { highlights?: Highlights } | undefined)?.highlights;
  const Maker = (globalThis as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (!registry || !Maker) return null;

  return { registry, make: (ranges) => new Maker(...ranges) };
}

/**
 * The element of each entry. The conversation draws exactly one element per entry, in their
 * order, and the messages that wait after them.
 */
function entryElement(conversation: Element, index: number): Element | null {
  return conversation.children[index] ?? null;
}

/**
 * The texts of the element that are searched as one: usually each on its own, but a line of a
 * diff is cut into pieces by its colours.
 */
function textRuns(element: Element): Text[][] {
  const runs: Text[][] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let line: Element | null = null;

  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const inLine = node.parentElement?.closest('.diff .text') ?? null;
    if (inLine !== null && inLine === line) runs.at(-1)?.push(node as Text);
    else runs.push([node as Text]);
    line = inLine;
  }

  return runs;
}

/** Where a place in the joined texts lies. At an edge, `end` prefers the text before it. */
function placeIn(run: Text[], at: number, end: boolean): [Text, number] {
  let before = 0;
  for (const node of run) {
    const inside = at - before;
    if (inside < node.length || (end && inside === node.length)) return [node, inside];
    before += node.length;
  }

  const last = run[run.length - 1]!;
  return [last, last.length];
}

/** Every place the text stands in the texts of the element. Case does not matter. */
function rangesOf(element: Element, wanted: string): Range[] {
  const ranges: Range[] = [];

  for (const run of textRuns(element)) {
    const text = run.map((node) => node.data).join('');
    const lower = text.toLowerCase();
    // A few letters change their length in lower case; then the places would not fit.
    if (lower.length !== text.length) continue;

    for (
      let at = lower.indexOf(wanted);
      at !== -1;
      at = lower.indexOf(wanted, at + wanted.length)
    ) {
      const range = document.createRange();
      range.setStart(...placeIn(run, at, false));
      range.setEnd(...placeIn(run, at + wanted.length, true));
      ranges.push(range);
    }
  }

  return ranges;
}

/** The element in which the text stands first. `null` if it stands nowhere. */
export function firstPlace(element: Element, query: string): Element | null {
  return rangesOf(element, query.toLowerCase())[0]?.startContainer.parentElement ?? null;
}

/** Takes all marks away again. */
export function clearMarks(conversation: Element | undefined): void {
  for (const element of conversation?.querySelectorAll(`[${HIT_ATTRIBUTE}]`) ?? []) {
    element.removeAttribute(HIT_ATTRIBUTE);
  }

  const painted = highlights();
  painted?.registry.delete(ALL_HITS);
  painted?.registry.delete(CURRENT_HIT);
}

/**
 * Marks the hits: `matches` are the places of the entries that hold `query`, `current` is
 * the place of the current hit among them. Gives the element of the current hit's entry.
 */
export function markHits(
  conversation: Element,
  matches: number[],
  current: number,
  query: string,
): Element | null {
  clearMarks(conversation);

  const currentElement =
    matches[current] === undefined ? null : entryElement(conversation, matches[current]);
  currentElement?.setAttribute(HIT_ATTRIBUTE, 'current');

  const painted = highlights();
  const wanted = query.toLowerCase();
  if (painted && wanted.trim() !== '') {
    const others: Range[] = [];
    const ofCurrent: Range[] = [];
    for (const index of matches) {
      const element = entryElement(conversation, index);
      if (!element) continue;

      (element === currentElement ? ofCurrent : others).push(...rangesOf(element, wanted));
    }
    painted.registry.set(ALL_HITS, painted.make(others));
    painted.registry.set(CURRENT_HIT, painted.make(ofCurrent));
  }

  return currentElement;
}

/**
 * The hit to start at: the first whose entry is in view or below it, as the user reads on
 * from there. If all hits lie above, the last one, which is the nearest.
 */
export function firstMatchInView(conversation: Element, matches: number[]): number {
  const top = conversation.getBoundingClientRect().top;
  const position = matches.findIndex((index) => {
    const element = entryElement(conversation, index);

    return element !== null && element.getBoundingClientRect().bottom > top;
  });

  return position === -1 ? Math.max(0, matches.length - 1) : position;
}
