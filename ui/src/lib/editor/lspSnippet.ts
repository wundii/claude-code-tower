// A snippet of a language server in the way of the editor: `$1` and `${1:name}` are places to
// fill in, `$0` is where the cursor ends.

/** Any of: an escaped sign, `$1`, `${1}`, `${1:name}`. */
const PARTS = /\\([\\$}])|\$(\d+)|\$\{(\d+)(?::([^}]*))?\}/g;

export function fromLspSnippet(text: string): string {
  return text.replace(
    PARTS,
    (_, escaped?: string, plain?: string, numbered?: string, name?: string) => {
      if (escaped !== undefined) return escaped === '}' ? '\\}' : escaped;

      const number = plain ?? numbered;
      if (number === '0') return `\${${name ?? ''}}`;
      return `\${${number}:${name ?? ''}}`;
    },
  );
}
