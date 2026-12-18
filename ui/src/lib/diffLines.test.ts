import { describe, expect, it } from 'vitest';
import { diffLines, foldUnchanged } from './diffLines';

const CHANGED = `diff --git a/README.md b/README.md
index 7c1d2e3..a4b5c6d 100644
--- a/README.md
+++ b/README.md
@@ -8,4 +8,5 @@ Tower behält deine Sessions im Blick.
 ## Entwicklung
 
-Alle Befehle stehen im Makefile.
+Alle Befehle laufen im Container.
+Auf dem Host ist nur Docker nötig.
 ## Lizenz
`;

describe('diffLines', () => {
  it('leaves out the header of Git and numbers the lines of both states', () => {
    const lines = diffLines(CHANGED);

    expect(lines?.rows).toEqual([
      {
        kind: 'section',
        place: { kind: 'lines', from: 8, to: 12 },
        context: 'Tower behält deine Sessions im Blick.',
      },
      { kind: 'same', oldLine: 8, newLine: 8, text: '## Entwicklung' },
      { kind: 'same', oldLine: 9, newLine: 9, text: '' },
      { kind: 'removed', oldLine: 10, text: 'Alle Befehle stehen im Makefile.' },
      { kind: 'added', newLine: 10, text: 'Alle Befehle laufen im Container.' },
      { kind: 'added', newLine: 11, text: 'Auf dem Host ist nur Docker nötig.' },
      { kind: 'same', oldLine: 11, newLine: 12, text: '## Lizenz' },
    ]);
  });

  it('counts the lines that came and went', () => {
    expect(diffLines(CHANGED)).toMatchObject({ added: 2, removed: 1 });
  });

  it('names the whole of a new and of a removed file', () => {
    const made = diffLines('--- /dev/null\n+++ b/neu.md\n@@ -0,0 +1,2 @@\n+eins\n+zwei\n');
    const gone = diffLines('--- a/alt.md\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-eins\n-zwei\n');

    expect(made?.rows[0]).toEqual({
      kind: 'section',
      place: { kind: 'new', count: 2 },
      context: '',
    });
    expect(made?.rows[2]).toEqual({ kind: 'added', newLine: 2, text: 'zwei' });
    expect(gone?.rows[0]).toEqual({
      kind: 'section',
      place: { kind: 'gone', count: 2 },
      context: '',
    });
    expect(gone?.rows[2]).toEqual({ kind: 'removed', oldLine: 2, text: 'zwei' });
  });

  it('starts anew at each section and skips the remark about the last line break', () => {
    const lines = diffLines(
      '@@ -1,1 +1,1 @@\n-a\n+b\n\\ No newline at end of file\n@@ -40,1 +40,2 @@ fn main()\n c\n+d\n',
    );

    expect(lines?.rows.at(-1)).toEqual({ kind: 'added', newLine: 41, text: 'd' });
    expect(lines?.rows.filter((row) => row.kind === 'section')).toHaveLength(2);
    expect(lines).toMatchObject({ added: 2, removed: 1 });
  });

  it('names the lines of a section, or the old ones if nothing of it is left', () => {
    const one = diffLines('@@ -3 +3 @@\n-a\n+b\n');
    const cut = diffLines('@@ -7,2 +6,0 @@\n-a\n-b\n');

    expect(one?.rows[0]).toMatchObject({ place: { kind: 'lines', from: 3, to: 3 } });
    expect(cut?.rows[0]).toMatchObject({ place: { kind: 'lines', from: 7, to: 8 } });
  });

  it('gives nothing for what has no section', () => {
    expect(diffLines('')).toBeNull();
    expect(diffLines('Binary files a/bild.png and b/bild.png differ\n')).toBeNull();
  });
});

describe('foldUnchanged', () => {
  const same = (item: string) => item === '=';
  const items = (text: string) => text.split('');
  const drawn = (text: string, opened: number[] = []) =>
    foldUnchanged(items(text), same, opened)
      .map((shown) => (shown.kind === 'fold' ? `[${shown.count}]` : shown.item))
      .join('');

  it('folds long unchanged stretches and keeps three lines next to each change', () => {
    expect(drawn('+' + '='.repeat(20) + '-')).toBe('+===[14]===-');
  });

  it('keeps nothing above the first change and below the last one', () => {
    expect(drawn('='.repeat(12) + '+' + '='.repeat(12))).toBe('[9]===+===[9]');
  });

  it('leaves short stretches alone', () => {
    expect(drawn('+' + '='.repeat(13) + '-')).toBe('+' + '='.repeat(13) + '-');
  });

  it('opens a fold the user opened', () => {
    expect(drawn('+' + '='.repeat(20) + '-', [4])).toBe('+' + '='.repeat(20) + '-');
  });
});
