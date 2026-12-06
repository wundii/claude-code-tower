// The front matter of a Markdown file: lines of settings between two `---` lines at its very
// start. It is no Markdown, so it is shown apart from the document.

export interface MarkdownFile {
  /** The settings without the `---` lines, or `null` if the file has none. */
  frontMatter: string | null;
  /** The document that follows. */
  body: string;
}

export function splitFrontMatter(text: string): MarkdownFile {
  const lines = text.split('\n');
  if (lines[0]?.trimEnd() !== '---') return { frontMatter: null, body: text };

  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---');
  if (end < 0) return { frontMatter: null, body: text };

  return {
    frontMatter: lines.slice(1, end).join('\n'),
    body: lines
      .slice(end + 1)
      .join('\n')
      .replace(/^\n+/, ''),
  };
}
