import { describe, expect, it } from 'vitest';
import { findEmoji, typedShortName, withEmoji } from './emoji';
import { mapText, parseMarkdown } from './markdown';

describe('emoji', () => {
  it('shows known short names as their emoji and leaves the rest', () => {
    expect(withEmoji('Sieht gut aus :thumbsup: :+1: :tada:')).toBe('Sieht gut aus 👍 👍 🎉');
    expect(withEmoji(':unbekannt: um 12:30:45 und a:x:b')).toBe(
      ':unbekannt: um 12:30:45 und a:x:b',
    );
    expect(withEmoji(':x:')).toBe('❌');
  });

  it('finds an emoji by its name first, then by a word, also a German one', () => {
    expect(findEmoji('thu').map((emoji) => emoji.char)).toEqual(['👍', '👎']);
    expect(findEmoji('rakete').map((emoji) => emoji.char)).toEqual(['🚀']);
    expect(findEmoji('+1').map((emoji) => emoji.char)).toEqual(['👍']);
    expect(findEmoji('', 3)).toHaveLength(3);
  });

  it('knows the short name typed before the caret', () => {
    expect(typedShortName('Gut :ta', 7)).toEqual({ start: 4, query: 'ta' });
    expect(typedShortName(':ro', 3)).toEqual({ start: 0, query: 'ro' });
    expect(typedShortName('Gut :t', 6)).toBeNull();
    expect(typedShortName('um 12:30', 8)).toBeNull();
  });

  it('leaves code as it is when the text of Markdown gets its emoji', () => {
    const blocks = mapText(
      parseMarkdown('**Toll** :tada: `:tada:`\n\n```\n:tada:\n```'),
      withEmoji,
    );

    expect(blocks).toEqual([
      {
        kind: 'paragraph',
        inline: [
          { kind: 'strong', inline: [{ kind: 'text', text: 'Toll' }] },
          { kind: 'text', text: ' 🎉 ' },
          { kind: 'code', text: ':tada:' },
        ],
      },
      { kind: 'code', language: '', code: ':tada:', document: null },
    ]);
  });
});
