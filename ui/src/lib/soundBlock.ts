// Reads an `audio` block of an answer (spec 0051): JSON that names one sound file or several.

/** A sound an answer names. */
export interface NamedSound {
  title: string;
  file: string;
}

/** The sounds a block names, or `null` if it is not written as agreed. */
export function readSounds(code: string): NamedSound[] | null {
  let written: unknown;
  try {
    written = JSON.parse(code);
  } catch {
    return null;
  }

  const sounds = (Array.isArray(written) ? written : [written]).map(readSound);
  const read = sounds.filter((sound) => sound !== null);

  return read.length > 0 && read.length === sounds.length ? read : null;
}

function readSound(written: unknown): NamedSound | null {
  if (typeof written !== 'object' || written === null) return null;

  const { title, file } = written as { title?: unknown; file?: unknown };
  if (typeof file !== 'string' || file.trim() === '') return null;

  const named = typeof title === 'string' && title.trim() !== '';
  return { file, title: named ? title : (file.split('/').pop() ?? file) };
}
