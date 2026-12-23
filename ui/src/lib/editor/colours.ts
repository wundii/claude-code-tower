// The colours of highlight.js as stretches of the text, for the editor: it draws its own lines
// and cannot take the HTML. So code looks the same here as wherever Tower shows some.

import { highlight } from '../highlight';

export interface Coloured {
  from: number;
  to: number;
  /** The classes of highlight.js. */
  name: string;
}

/** A longer text stays without colours: they are found anew after each pause in typing. */
const MOST = 400_000;

/** The coloured stretches in the order they begin; one inside another comes after it. */
export function colouredParts(code: string, language: string): Coloured[] {
  const html = code.length > MOST ? null : highlight(code, language);
  if (html === null) return [];

  const parts: Coloured[] = [];
  const open: Coloured[] = [];
  let at = 0;
  // Everything but the spans of highlight.js is escaped: `&…;` stands for one character.
  for (const [token, name] of html.matchAll(/<span class="([^"]*)">|<\/span>|&[^;]+;|[^<&]+/g)) {
    if (name !== undefined) {
      const part = { from: at, to: at, name };
      parts.push(part);
      open.push(part);
    } else if (token === '</span>') {
      const part = open.pop();
      if (part) part.to = at;
    } else {
      at += token.startsWith('&') ? 1 : token.length;
    }
  }

  return parts.filter(({ from, to }) => to > from);
}
