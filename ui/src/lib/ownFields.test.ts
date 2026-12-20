import { describe, expect, it } from 'vitest';

// A field for text is drawn by TextField.svelte. What still writes its own `<input>` or
// `<textarea>` for text is counted here: the input to Claude and what waits to be sent, the
// comment with its emoji (design patterns, "Was kein Textfeld ist"). The numbers only go down.
// A component that needs a field takes `TextField`; one that needs another kind asks first.
const OWN: Record<string, number> = {
  'lib/Console.svelte': 1,
  'lib/EmojiField.svelte': 1,
  'lib/QueuedEditor.svelte': 1,
};

/** Every component by its path below `src`, such as `lib/Console.svelte`. */
const sources = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../**/*.svelte', { query: '?raw', import: 'default', eager: true }),
  ).map(([path, source]) => [path.replace(/^\.\.\//, '').replace(/^\.\//, 'lib/'), source]),
);

/** The fields for text a component writes itself: no checkbox, radio, slider or file. */
function fieldsOf(source: string): number {
  const tags = source.match(/<(?:input|textarea)\b[^>]*>/g) ?? [];

  return tags.filter((tag) => !/type="(?:checkbox|radio|range|file)"/.test(tag)).length;
}

describe('fields for text outside of TextField.svelte', () => {
  it('are no more than the ones that are known', () => {
    const more: string[] = [];

    for (const [file, source] of Object.entries(sources)) {
      if (file === 'lib/TextField.svelte') continue;

      const count = fieldsOf(source);
      const known = OWN[file] ?? 0;
      if (count > known) more.push(`${file}: ${count} instead of ${known}`);
    }

    expect(more).toEqual([]);
  });

  it('are counted exactly, so that the list shrinks with them', () => {
    const fewer = Object.entries(OWN)
      .map(([file, known]) => {
        const count = fieldsOf(sources[file] ?? '');

        return count < known ? `${file}: ${count}, the list says ${known}` : null;
      })
      .filter((line) => line !== null);

    expect(fewer).toEqual([]);
  });
});
