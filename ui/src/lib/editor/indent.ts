// What the Tab key puts in: what the file does already.

export interface Indent {
  tabs: boolean;
  /** How many spaces one step is, and how wide a tab is drawn. */
  width: number;
}

const USUAL_WIDTH = 4;
/** So many lines tell enough about a file. */
const LOOKED_AT = 2000;

/** How a file is indented; four spaces if it does not say. */
export function indentOf(text: string): Indent {
  let tabs = 0;
  let spaces = 0;
  let before = 0;
  const steps: Record<number, number> = {};

  for (const line of text.split('\n', LOOKED_AT)) {
    // An empty line says nothing, and the star of a comment stands one space further in.
    if (line.trim() === '' || /^\s+\*/.test(line)) continue;

    if (line.startsWith('\t')) {
      tabs += 1;
      continue;
    }
    const depth = line.length - line.trimStart().length;
    if (depth > 0) spaces += 1;
    const step = depth - before;
    if (step >= 2 && step <= 8) steps[step] = (steps[step] ?? 0) + 1;
    before = depth;
  }
  if (tabs > spaces) return { tabs: true, width: USUAL_WIDTH };

  const [step] = Object.entries(steps).sort((one, other) => other[1] - one[1])[0] ?? [];
  return { tabs: false, width: step === undefined ? USUAL_WIDTH : Number(step) };
}
