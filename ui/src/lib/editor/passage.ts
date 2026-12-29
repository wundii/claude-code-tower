// A passage of a file as Claude gets it in a message: where it stands, then its text.

import type { PassageForClaude } from './fileEditor.svelte';

/** The numbers of the lines: `12`, or `12–20`. */
export function linesText({ lines }: PassageForClaude): string {
  return lines.from === lines.to ? `${lines.from}` : `${lines.from}–${lines.to}`;
}

/** A row of backticks longer than any in the text, so that nothing in it ends the block. */
function fenceFor(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((row) => row.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

/** The path is relative to the project of the session, if the file lies in it. */
export function passageText(passage: PassageForClaude, projectPath: string): string {
  const { path, lines, language, text } = passage;
  const root = `${projectPath}/`;
  const shown = path.startsWith(root) ? path.slice(root.length) : path;
  const place = lines.from === lines.to ? lines.from : `${lines.from}-${lines.to}`;
  const fence = fenceFor(text);

  return `${shown}:${place}\n${fence}${language}\n${text.replace(/\n$/, '')}\n${fence}`;
}
