// Marks the hits of the search in the drawn conversation: the entry of the current hit gets
// an attribute the styles pick up, and the found text itself is painted with the browser's
// highlights, which leave the elements as they are. A browser without highlights still
// marks the entry.

/** The attribute on the element of the current hit's entry. */
export const HIT_ATTRIBUTE = 'data-search-hit';

/** The names of the highlights, as the styles know them (`::highlight(…)`). */
const ALL_HITS = 'tower-search';
const CURRENT_HIT = 'tower-search-current';
/** The places of a text in a file that is shown beside the hits. */
const IN_FILE = 'tower-file-search';
/** The place among them the search in the file stands at. */
const IN_FILE_CURRENT = 'tower-file-search-current';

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
 * The attribute with the places of the entries an element of the conversation shows, with
 * blanks between them. Agents that started together share one panel, so the elements cannot
 * be counted: there are fewer of them than entries.
 */
export const ENTRY_ATTRIBUTE = 'data-entry';

/** The element of each entry the conversation shows, by the place of the entry. */
function entryElements(conversation: Element): Map<number, Element> {
  const elements = new Map<number, Element>();
  for (const element of conversation.children) {
    const places = element.getAttribute(ENTRY_ATTRIBUTE);
    if (places === null) continue;

    for (const place of places.split(' ')) elements.set(Number(place), element);
  }

  return elements;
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

/** The text in lower case, letter by letter in its old place. */
function lowerInPlace(text: string): string {
  const lower = text.toLowerCase();
  if (lower.length === text.length) return lower;

  // A few letters change their length in lower case. They stay as they are.
  return Array.from(text, (letter) => {
    const small = letter.toLowerCase();
    return small.length === letter.length ? small : letter;
  }).join('');
}

/**
 * Every place the text stands at in the element, whose texts are read as one: the colours of
 * code cut it into many pieces. Case does not matter; the text is taken without the spaces
 * around it.
 */
export function textRanges(element: Element, query: string): Range[] {
  const wanted = query.trim().toLowerCase();
  if (wanted === '') return [];

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes: { node: Text; from: number }[] = [];
  let whole = '';
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    nodes.push({ node: node as Text, from: whole.length });
    whole += (node as Text).data;
  }

  const lower = lowerInPlace(whole);
  const ranges: Range[] = [];
  // The places come in order, so the pieces are gone through only once.
  let piece = 0;
  const pieceAt = (place: number) => {
    while (nodes[piece + 1] !== undefined && nodes[piece + 1]!.from <= place) piece += 1;
    return nodes[piece]!;
  };
  for (let at = lower.indexOf(wanted); at !== -1; at = lower.indexOf(wanted, at + wanted.length)) {
    const range = document.createRange();
    const first = pieceAt(at);
    range.setStart(first.node, at - first.from);
    const last = pieceAt(at + wanted.length - 1);
    range.setEnd(last.node, at + wanted.length - last.from);
    ranges.push(range);
  }
  return ranges;
}

/** Marks places in a file; the one at `current` stands out. `-1` for none. */
export function markTextRanges(ranges: Range[], current: number): void {
  const painted = highlights();
  if (!painted) return;

  painted.registry.set(IN_FILE, painted.make(ranges.filter((_, index) => index !== current)));
  painted.registry.set(IN_FILE_CURRENT, painted.make(ranges[current] ? [ranges[current]] : []));
}

/** Marks every place the text stands at in the element. */
export function markText(element: Element, query: string): void {
  if (!highlights()) return;
  markTextRanges(textRanges(element, query), -1);
}

/** Takes the marks in a file away again. */
export function clearTextMarks(): void {
  highlights()?.registry.delete(IN_FILE);
  highlights()?.registry.delete(IN_FILE_CURRENT);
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

  const elements = entryElements(conversation);
  const currentElement = elements.get(matches[current] ?? -1) ?? null;
  currentElement?.setAttribute(HIT_ATTRIBUTE, 'current');

  const painted = highlights();
  const wanted = query.toLowerCase();
  if (painted && wanted.trim() !== '') {
    const others: Range[] = [];
    const ofCurrent: Range[] = [];
    // Several hits can stand in one element.
    const found = new Set(matches.map((index) => elements.get(index)));
    for (const element of found) {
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
  const elements = entryElements(conversation);
  const position = matches.findIndex((index) => {
    const element = elements.get(index);

    return element !== undefined && element.getBoundingClientRect().bottom > top;
  });

  return position === -1 ? Math.max(0, matches.length - 1) : position;
}
