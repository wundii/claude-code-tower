import { describe, expect, it } from 'vitest';
import { diffParts, type DiffPart } from './diffParts';

/** The lines of a part as text, with their signs. */
function drawn(part: DiffPart | undefined): string[] {
  const signs = { added: '+', removed: '-', same: ' ' };
  return (part?.lines.rows ?? []).map((row) =>
    row.kind === 'section' ? '@@' : signs[row.kind] + row.text,
  );
}

describe('diffParts', () => {
  it('takes a diff of Git apart into its files', () => {
    const parts = diffParts(
      [
        'diff --git a/src/a.php b/src/a.php',
        'index 3b1c2a4..9e8d7f6 100644',
        '--- a/src/a.php',
        '+++ b/src/a.php',
        '@@ -5,3 +5,3 @@ class A',
        ' {',
        '--- eins',
        '+++ zwei',
        ' }',
        'diff --git a/neu.ts b/neu.ts',
        'new file mode 100644',
        '--- /dev/null',
        '+++ b/neu.ts',
        '@@ -0,0 +1 @@',
        '+export {};',
        '\\ No newline at end of file',
        'diff --git a/alt b.md b/neu b.md',
        'similarity index 100%',
        'rename from alt b.md',
        'rename to neu b.md',
        'diff --git a/bild.png b/bild.png',
        'index 1..2 100644',
        'Binary files a/bild.png and b/bild.png differ',
        '',
      ].join('\n'),
    );

    expect(parts.map(({ path, change, language }) => [path, change, language])).toEqual([
      ['src/a.php', 'edited', 'php'],
      ['neu.ts', 'created', 'ts'],
      ['neu b.md', 'renamed', 'md'],
      ['bild.png', 'edited', 'png'],
    ]);
    // Lines that look like the names of a file are lines like any other.
    expect(drawn(parts[0])).toEqual(['@@', ' {', '--- eins', '+++ zwei', ' }']);
    expect(parts[0]!.lines.rows[1]).toMatchObject({ oldLine: 5, newLine: 5 });
    expect(drawn(parts[1])).toEqual(['@@', '+export {};']);
    expect(parts[2]!.before).toBe('alt b.md');
    expect(drawn(parts[2])).toEqual([]);
    expect(drawn(parts[3])).toEqual([' Binary files a/bild.png and b/bild.png differ']);
  });

  it('reads names Git writes in quotes', () => {
    const [part] = diffParts(
      '--- "a/\\303\\274ber \\"uns\\".md"\n+++ "b/\\303\\274ber \\"uns\\".md"\n@@ -1 +1 @@\n-a\n+b',
    );

    expect(part?.path).toBe('über "uns".md');
  });

  it('keeps every line of a diff that only looks like one', () => {
    const [part, ...more] = diffParts(
      'function a() {\n-  return 1;\n\n+  return 2;\n @@ hier @@\n}\n',
    );

    expect(more).toEqual([]);
    expect(part).toMatchObject({ path: null, numbered: false });
    expect(drawn(part)).toEqual([
      ' function a() {',
      '-  return 1;',
      ' ',
      '+  return 2;',
      ' @@ hier @@',
      ' }',
    ]);
    expect(part!.lines).toMatchObject({ added: 1, removed: 1 });
  });

  it('takes two files without the lines of Git apart, but no removed comment', () => {
    const two =
      '--- a/x.sql\n+++ b/x.sql\n@@ -1 +1 @@\n-a\n+b\n--- a/y.sql\n+++ b/y.sql\n@@ -1 +1 @@\n-c\n+d';
    expect(diffParts(two).map((part) => part.path)).toEqual(['x.sql', 'y.sql']);

    const comment = ' select 1\n--- alt\n+-- neu';
    expect(drawn(diffParts(comment)[0])).toEqual([' select 1', '--- alt', '+-- neu']);
  });
});
