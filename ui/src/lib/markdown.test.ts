import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './markdown';

describe('parseMarkdown', () => {
  it('reads a paragraph with bold, italic, struck and code parts', () => {
    expect(parseMarkdown('Das ist **fett**, *kursiv*, ~~weg~~ und `code`.')).toEqual([
      {
        kind: 'paragraph',
        inline: [
          { kind: 'text', text: 'Das ist ' },
          { kind: 'strong', inline: [{ kind: 'text', text: 'fett' }] },
          { kind: 'text', text: ', ' },
          { kind: 'emphasis', inline: [{ kind: 'text', text: 'kursiv' }] },
          { kind: 'text', text: ', ' },
          { kind: 'strike', inline: [{ kind: 'text', text: 'weg' }] },
          { kind: 'text', text: ' und ' },
          { kind: 'code', text: 'code' },
          { kind: 'text', text: '.' },
        ],
      },
    ]);
  });

  it('reads headings with their level', () => {
    expect(parseMarkdown('# Eins\n\n### Drei')).toEqual([
      { kind: 'heading', level: 1, inline: [{ kind: 'text', text: 'Eins' }] },
      { kind: 'heading', level: 3, inline: [{ kind: 'text', text: 'Drei' }] },
    ]);
  });

  it('reads a code block with its language', () => {
    expect(parseMarkdown('```php\n<?php\n\necho 1;\n```')).toEqual([
      { kind: 'code', language: 'php', code: '<?php\n\necho 1;', document: null },
    ]);
  });

  it('takes a code block that is not closed yet as code to the end', () => {
    expect(parseMarkdown('So:\n\n```rust\nfn main() {')).toMatchObject([
      { kind: 'paragraph' },
      { kind: 'code', language: 'rust', code: 'fn main() {' },
    ]);
  });

  it('reads a code block that is Markdown itself as a document', () => {
    const [block] = parseMarkdown('```md\n# Titel\n\n- eins\n```');

    expect(block).toMatchObject({
      kind: 'code',
      language: 'md',
      code: '# Titel\n\n- eins',
      document: [{ kind: 'heading', level: 1 }, { kind: 'list' }],
    });
  });

  it('takes a table inside a code block as code', () => {
    expect(parseMarkdown('```\n| a | b |\n|---|---|\n```')).toEqual([
      { kind: 'code', language: '', code: '| a | b |\n|---|---|', document: null },
    ]);
  });

  it('reads a table with its alignments and formatted cells', () => {
    const [table] = parseMarkdown('| Befehl | Zweck |\n|:--|--:|\n| `make dev` | **Starten** |');

    expect(table).toEqual({
      kind: 'table',
      header: [[{ kind: 'text', text: 'Befehl' }], [{ kind: 'text', text: 'Zweck' }]],
      alignments: ['left', 'right'],
      rows: [
        [
          [{ kind: 'code', text: 'make dev' }],
          [{ kind: 'strong', inline: [{ kind: 'text', text: 'Starten' }] }],
        ],
      ],
    });
  });

  it('reads a numbered list with its start and a nested list', () => {
    const [list] = parseMarkdown('3. drei\n   - innen\n4. vier');

    expect(list).toMatchObject({
      kind: 'list',
      ordered: true,
      start: 3,
      items: [
        {
          checked: null,
          blocks: [{ kind: 'paragraph' }, { kind: 'list', ordered: false, items: [{}] }],
        },
        {
          checked: null,
          blocks: [{ kind: 'paragraph', inline: [{ kind: 'text', text: 'vier' }] }],
        },
      ],
    });
  });

  it('reads a task list with what is done', () => {
    const [list] = parseMarkdown('- [x] fertig\n- [ ] offen');

    expect(list).toMatchObject({ items: [{ checked: true }, { checked: false }] });
    expect(list).toMatchObject({
      items: [{ blocks: [{ kind: 'paragraph', inline: [{ kind: 'text', text: 'fertig' }] }] }, {}],
    });
  });

  it('leaves out the last entry of a list while it has only its marker', () => {
    expect(parseMarkdown('So:\n\n-')).toMatchObject([{ kind: 'paragraph' }]);
    expect(parseMarkdown('- eins\n- ')).toMatchObject([
      { kind: 'list', items: [{ blocks: [{ kind: 'paragraph' }] }] },
    ]);
    expect(parseMarkdown('- eins\n- z')).toMatchObject([{ kind: 'list', items: [{}, {}] }]);
  });

  it('reads a quote, a rule and a link', () => {
    expect(parseMarkdown('> Zitat\n\n---\n\n[Tower](https://example.org)')).toEqual([
      { kind: 'quote', blocks: [{ kind: 'paragraph', inline: [{ kind: 'text', text: 'Zitat' }] }] },
      { kind: 'rule' },
      {
        kind: 'paragraph',
        inline: [
          { kind: 'link', href: 'https://example.org', inline: [{ kind: 'text', text: 'Tower' }] },
        ],
      },
    ]);
  });

  it('marks the names of pages and PDFs, in a text and as code', () => {
    const inlineOf = (source: string) => {
      const [block] = parseMarkdown(source);
      return block?.kind === 'paragraph' ? block.inline : null;
    };
    const document = (name: string, code = false) => ({ kind: 'document', name, code });

    expect(inlineOf('Liegt in docs/entwürfe/a-b_c.html und ~/x/Rechnung.PDF.')).toEqual([
      { kind: 'text', text: 'Liegt in ' },
      document('docs/entwürfe/a-b_c.html'),
      { kind: 'text', text: ' und ' },
      document('~/x/Rechnung.PDF'),
      { kind: 'text', text: '.' },
    ]);
    expect(inlineOf('`/tmp/seite.htm`')).toEqual([document('/tmp/seite.htm', true)]);
    expect(inlineOf('Siehe README.md und `docs/claude.md`.')).toEqual([
      { kind: 'text', text: 'Siehe ' },
      document('README.md'),
      { kind: 'text', text: ' und ' },
      document('docs/claude.md', true),
      { kind: 'text', text: '.' },
    ]);
    expect(inlineOf('(siehe bericht.pdf)')).toEqual([
      { kind: 'text', text: '(siehe ' },
      document('bericht.pdf'),
      { kind: 'text', text: ')' },
    ]);
  });

  it('takes nothing else for the name of a page or a PDF', () => {
    const inlineOf = (source: string) => {
      const [block] = parseMarkdown(source);
      return block?.kind === 'paragraph' ? block.inline : null;
    };
    for (const plain of ['Cargo.toml', 'seite.html.twig', 'html', 'a.pdfx', 'a.md5', 'x.html/y']) {
      expect(inlineOf(plain)).toEqual([{ kind: 'text', text: plain }]);
    }
    expect(inlineOf('`cat a.html`')).toEqual([{ kind: 'code', text: 'cat a.html' }]);
    expect(inlineOf('`open a.pdf b.pdf`')).toEqual([{ kind: 'code', text: 'open a.pdf b.pdf' }]);
  });

  it('makes a link of the address of a file, in the text and as code', () => {
    const link = (href: string) => ({ kind: 'link', href, inline: [{ kind: 'text', text: href }] });
    const inlineOf = (source: string) => {
      const [block] = parseMarkdown(source);
      return block?.kind === 'paragraph' ? block.inline : null;
    };

    expect(inlineOf('Liegt unter file:///home/me/mr-review/a_b.html.')).toEqual([
      { kind: 'text', text: 'Liegt unter ' },
      link('file:///home/me/mr-review/a_b.html'),
      { kind: 'text', text: '.' },
    ]);
    expect(inlineOf('(file:///a/b.png), dann')).toEqual([
      { kind: 'text', text: '(' },
      link('file:///a/b.png'),
      { kind: 'text', text: '), dann' },
    ]);
    expect(inlineOf('`file:///a/b.png`')).toEqual([
      {
        kind: 'link',
        href: 'file:///a/b.png',
        inline: [{ kind: 'code', text: 'file:///a/b.png' }],
      },
    ]);
    // A link stays one link, whatever its text is.
    expect(inlineOf('[file:///a/b.png](file:///a/b.png)')).toEqual([link('file:///a/b.png')]);
    expect(inlineOf('<file:///a/b.png>')).toEqual([link('file:///a/b.png')]);
  });

  it('reads a picture with where it lies and what it shows', () => {
    expect(parseMarkdown('![Das Fenster](assets/fenster.png)')).toEqual([
      {
        kind: 'paragraph',
        inline: [{ kind: 'image', source: 'assets/fenster.png', description: 'Das Fenster' }],
      },
    ]);
  });

  it('keeps HTML and special characters as the text they are', () => {
    expect(parseMarkdown('a < b & c <i>x</i>\n\n<div>roh</div>')).toEqual([
      {
        kind: 'paragraph',
        inline: [
          { kind: 'text', text: 'a < b & c ' },
          { kind: 'text', text: '<i>' },
          { kind: 'text', text: 'x' },
          { kind: 'text', text: '</i>' },
        ],
      },
      { kind: 'paragraph', inline: [{ kind: 'text', text: '<div>roh</div>' }] },
    ]);
  });

  it('has no blocks for an empty text', () => {
    expect(parseMarkdown('')).toEqual([]);
  });
});
