// The colours a language server gives the names of a file, laid over the HTML of
// highlight.js (spec 0035, F1 to F3). A name gets a span of its own inside the parts of
// highlight.js; one that would cross the edge of such a part keeps its colour from there.
// The span says where the name starts (`data-at="line:column"`), for Strg+Klick (S1).

import type { CodeToken } from './bridge';

/** Where each line of the code starts, in UTF-16 units like the columns of the tokens. */
function lineStarts(code: string): number[] {
  const starts = [0];
  for (let at = code.indexOf('\n'); at !== -1; at = code.indexOf('\n', at + 1)) {
    starts.push(at + 1);
  }
  return starts;
}

function classOf(token: CodeToken): string {
  return `token ${token.kind}${token.deprecated ? ' deprecated' : ''}`;
}

/** The HTML of highlight.js for `code`, with a span around each name of `tokens`. */
export function withTokens(html: string, code: string, tokens: CodeToken[]): string {
  const starts = lineStarts(code);
  const ranges = tokens
    .flatMap((token) => {
      const start = starts[token.line];
      if (start === undefined) return [];
      const from = start + token.column;
      const to = from + token.length;
      const end = starts[token.line + 1] ?? code.length + 1;
      return token.length > 0 && to < end
        ? [{ from, to, name: classOf(token), at: `${token.line}:${token.column}` }]
        : [];
    })
    .sort((a, b) => a.from - b.from);

  let out = '';
  /** How many characters of the code the HTML so far stands for. */
  let at = 0;
  let next = 0;
  /** The token whose span is open, until where it goes. */
  let open: { to: number } | null = null;

  const parts = html.match(/<[^>]*>|&[^;]+;|[^<&]/g) ?? [];
  for (const part of parts) {
    if (part.startsWith('<')) {
      // A name that would cross the edge of a part keeps the colour of highlight.js.
      if (open !== null) {
        out = dropOpen(out);
        open = null;
      }
      out += part;
      continue;
    }

    while (open === null && next < ranges.length && (ranges[next]?.from ?? Infinity) < at) next++;
    const range = ranges[next];
    if (open === null && range?.from === at) {
      out += `<span class="${range.name}" data-at="${range.at}">${OPEN_MARK}`;
      open = { to: range.to };
      next++;
    }
    out += part;
    at++;
    if (open?.to === at) {
      out = out.replace(OPEN_MARK, '') + '</span>';
      open = null;
    }
  }
  return open === null ? out : dropOpen(out);
}

/** Marks a span that is open until it is known that it closes in the same part. */
const OPEN_MARK = '\u0000';

/** Takes back the span opened last, which would cross the edge of a part. */
function dropOpen(out: string): string {
  const mark = out.lastIndexOf(OPEN_MARK);
  const start = out.lastIndexOf('<span', mark);
  return out.slice(0, start) + out.slice(mark + 1);
}
