// The name of a model as people say it, made from the id Claude Code names it by.

/**
 * `claude-fable-5-2` becomes `Fable 5.2`. A date at the end and a note in brackets are left
 * out. An id that is built differently stays as it is.
 */
export function modelName(id: string): string {
  const parts = id
    .replace(/\[.*\]$/, '')
    .replace(/^claude-/, '')
    .replace(/-\d{8}$/, '')
    .split('-')
    .filter(Boolean);
  if (parts.length === 0) return id;

  const named: string[] = [];
  for (const part of parts) {
    const last = named.at(-1);
    if (/^\d+$/.test(part) && last !== undefined && /^[\d.]+$/.test(last)) {
      named[named.length - 1] = `${last}.${part}`;
    } else {
      named.push(/^\d/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1));
    }
  }

  return named.join(' ');
}
