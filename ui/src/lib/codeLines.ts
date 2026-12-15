// Code as single lines, for a block that breaks long ones and shows only the start of a
// long text (spec 0003, D6b and D6c).

/** What a folded block shows of its code. */
export interface FoldedCode {
  code: string;
  /** How many lines are left out entirely. */
  hiddenLines: number;
  /** Something is left out: whole lines, or the end of a very long one. */
  shortened: boolean;
}

/** The first lines of the code, at most `lines` of them and `characters` in all. */
export function fold(code: string, lines: number, characters = Infinity): FoldedCode {
  // A line break at the very end starts no line of its own.
  const all = code.replace(/\n$/, '').split('\n');
  const start = all.slice(0, lines).join('\n');
  if (start.length <= characters) {
    const hiddenLines = Math.max(all.length - lines, 0);
    return { code: hiddenLines > 0 ? start : code, hiddenLines, shortened: hiddenLines > 0 };
  }

  // Half a character at the cut would show as a replacement mark.
  const cut = start.slice(0, characters).replace(/[\uD800-\uDBFF]$/, '');
  return { code: cut, hiddenLines: all.length - cut.split('\n').length, shortened: true };
}

/**
 * The lines of highlighted code, each with its line break and valid HTML by itself: a
 * coloured part that goes on over several lines is closed and opened again at each break.
 */
export function highlightedLines(html: string): string[] {
  const lines: string[] = [];
  let open: string[] = [];
  let line = '';

  for (const token of html.match(/<span[^>]*>|<\/span>|\n|[^<\n]+/g) ?? []) {
    if (token === '\n') {
      lines.push(`${line}\n${'</span>'.repeat(open.length)}`);
      line = open.join('');
      continue;
    }

    if (token === '</span>') open = open.slice(0, -1);
    else if (token.startsWith('<span')) open = [...open, token];
    line += token;
  }

  return line === '' ? lines : [...lines, line];
}

/** The lines of plain code, each with its line break. */
export function plainLines(code: string): string[] {
  return code.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}
