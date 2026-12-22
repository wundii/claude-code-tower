// Reads the Markdown of an answer of Claude into blocks the UI can draw. This module is the
// only one that knows the library behind it (marked). Nothing here produces HTML: what the
// answer contains as HTML stays text.

import { lexer } from 'marked';
import type { Token, Tokens } from 'marked';

/** The names of a code block's language that mean Markdown. */
const MARKDOWN_NAMES = ['md', 'markdown'];

export type Alignment = 'left' | 'center' | 'right' | null;

/** A part of a line. */
export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'strong' | 'emphasis' | 'strike'; inline: Inline[] }
  | { kind: 'link'; href: string; inline: Inline[] }
  /** The name of a page, a PDF or a Markdown file (spec 0042); `code` if it was set as code. */
  | { kind: 'document'; name: string; code: boolean }
  | { kind: 'image'; source: string; description: string }
  | { kind: 'break' };

export interface ListItem {
  /** `true` or `false` for an entry of a task list, `null` for an ordinary entry. */
  checked: boolean | null;
  blocks: Block[];
}

/** A part of an answer that stands by itself. */
export type Block =
  | { kind: 'paragraph'; inline: Inline[] }
  | { kind: 'heading'; level: number; inline: Inline[] }
  | {
      kind: 'code';
      language: string;
      code: string;
      /** The blocks of the code, if it is Markdown itself: then it is drawn, not listed. */
      document: Block[] | null;
    }
  | { kind: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { kind: 'quote'; blocks: Block[] }
  | { kind: 'table'; header: Inline[][]; alignments: Alignment[]; rows: Inline[][][] }
  | { kind: 'rule' };

function text(value: string): Inline[] {
  return value === '' ? [] : [{ kind: 'text', text: value }];
}

/** An address of a file as it stands in a text. What ends a sentence is not part of it. */
const FILE_ADDRESS = /file:\/\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]}*…]/g;

/** What a name of a file is made of, apart from the `/` between its folders. */
const NAME = String.raw`[\p{L}\p{N}_.@%+-]`;
/**
 * The name of a page, a PDF or a Markdown file as it stands in a text (spec 0042, DT1): no
 * blanks, with or without folders, ending in `.html`, `.htm`, `.pdf` or `.md`. A longer
 * ending (`.html.twig`) is none of them.
 */
const DOCUMENT = String.raw`(?:~/|/)?${NAME}+(?:/${NAME}+)*\.(?:html?|pdf|md)`;
const DOCUMENT_NAME = new RegExp(
  String.raw`(?<![\p{L}\p{N}_/.~:-])${DOCUMENT}(?!\.?[\p{L}\p{N}_/-])`,
  'giu',
);
const WHOLE_DOCUMENT_NAME = new RegExp(`^${DOCUMENT}$`, 'iu');

/** A text with the names of pages and PDFs in it marked as such. */
function withDocuments(value: string): Inline[] {
  const parts: Inline[] = [];
  let at = 0;
  for (const found of value.matchAll(DOCUMENT_NAME)) {
    const [name] = found;
    parts.push(...text(value.slice(at, found.index)), { kind: 'document', name, code: false });
    at = found.index + name.length;
  }

  return [...parts, ...text(value.slice(at))];
}

/**
 * A text with the addresses of files in it as links, and the names of pages and PDFs marked.
 * The addresses on the web the library finds.
 */
function withFileLinks(value: string): Inline[] {
  const parts: Inline[] = [];
  let at = 0;
  for (const found of value.matchAll(FILE_ADDRESS)) {
    const [href] = found;
    parts.push(...withDocuments(value.slice(at, found.index)), {
      kind: 'link',
      href,
      inline: text(href),
    });
    at = found.index + href.length;
  }

  return [...parts, ...withDocuments(value.slice(at))];
}

/** `inLink`: the parts stand in a link already, so nothing in them is another one. */
function inlines(tokens: Token[] | undefined, inLink = false): Inline[] {
  return (tokens ?? []).flatMap((token): Inline[] => {
    switch (token.type) {
      case 'strong':
        return [{ kind: 'strong', inline: inlines(token.tokens, inLink) }];
      case 'em':
        return [{ kind: 'emphasis', inline: inlines(token.tokens, inLink) }];
      case 'del':
        return [{ kind: 'strike', inline: inlines(token.tokens, inLink) }];
      case 'codespan':
        return [codeOrLink((token as Tokens.Codespan).text, inLink)];
      case 'br':
        return [{ kind: 'break' }];
      case 'link':
        return [
          { kind: 'link', href: (token as Tokens.Link).href, inline: inlines(token.tokens, true) },
        ];
      case 'image':
        // Whether the picture is shown, or its description stands for it, decides who draws.
        return [
          {
            kind: 'image',
            source: (token as Tokens.Image).href,
            description: (token as Tokens.Image).text,
          },
        ];
      case 'text':
        if (token.tokens) return inlines(token.tokens, inLink);
        return inLink
          ? text((token as Tokens.Text).text)
          : withFileLinks((token as Tokens.Text).text);
      default:
        // Escaped characters and HTML: shown as the text they are.
        return text('text' in token ? (token.text as string) : token.raw);
    }
  });
}

/**
 * Code that is nothing but the address of a file leads to it, too. Code that is nothing but
 * the name of a page or a PDF is marked as one.
 */
function codeOrLink(code: string, inLink: boolean): Inline {
  const part: Inline = { kind: 'code', text: code };
  if (!inLink && WHOLE_DOCUMENT_NAME.test(code)) {
    return { kind: 'document', name: code, code: true };
  }
  const isFile = !inLink && /^file:\/\/\/\S+$/.test(code);

  return isFile ? { kind: 'link', href: code, inline: [part] } : part;
}

function blocks(tokens: Token[]): Block[] {
  return tokens.flatMap((token): Block[] => {
    switch (token.type) {
      case 'space':
      case 'def':
      case 'checkbox':
        return [];
      case 'heading':
        return [
          {
            kind: 'heading',
            level: (token as Tokens.Heading).depth,
            inline: inlines(token.tokens),
          },
        ];
      case 'code': {
        const code = token as Tokens.Code;
        // Only the first word after the fence names the language.
        const language = (code.lang ?? '').split(/\s/)[0] ?? '';
        const isMarkdown = MARKDOWN_NAMES.includes(language.toLowerCase());
        return [
          {
            kind: 'code',
            language,
            code: code.text,
            document: isMarkdown ? parseMarkdown(code.text) : null,
          },
        ];
      }
      case 'hr':
        return [{ kind: 'rule' }];
      case 'blockquote':
        return [{ kind: 'quote', blocks: blocks(token.tokens ?? []) }];
      case 'list': {
        const list = token as Tokens.List;
        const items = list.items.map((item) => ({
          checked: item.task ? item.checked === true : null,
          blocks: blocks(item.tokens),
        }));
        // The last entry of an answer that is still being written may have its marker only.
        // It is drawn once it has something to show: an entry that stood there empty first
        // kept its marker on a line of its own in WebKitGTK.
        if (items.at(-1)?.blocks.length === 0) items.pop();
        if (items.length === 0) return [];

        return [
          {
            kind: 'list',
            ordered: list.ordered,
            start: list.start === '' ? 1 : list.start,
            items,
          },
        ];
      }
      case 'table': {
        const table = token as Tokens.Table;
        return [
          {
            kind: 'table',
            header: table.header.map((cell) => inlines(cell.tokens)),
            alignments: table.align,
            rows: table.rows.map((row) => row.map((cell) => inlines(cell.tokens))),
          },
        ];
      }
      case 'html':
        return [{ kind: 'paragraph', inline: text((token as Tokens.HTML).text.trimEnd()) }];
      default:
        // Paragraphs, and the plain text of a list entry.
        return [
          {
            kind: 'paragraph',
            inline: inlines('tokens' in token && token.tokens ? token.tokens : [token]),
          },
        ];
    }
  });
}

/** The blocks of a Markdown text, in their order. */
export function parseMarkdown(source: string): Block[] {
  return blocks(lexer(source));
}

/** The inline parts with `change` done to every plain text in them, code left as it is. */
function mapInline(parts: Inline[], change: (text: string) => string): Inline[] {
  return parts.map((part): Inline => {
    switch (part.kind) {
      case 'text':
        return { kind: 'text', text: change(part.text) };
      case 'strong':
      case 'emphasis':
      case 'strike':
      case 'link':
        return { ...part, inline: mapInline(part.inline, change) };
      default:
        return part;
    }
  });
}

/** The blocks with `change` done to every plain text in them; code blocks stay as they are. */
export function mapText(source: Block[], change: (text: string) => string): Block[] {
  return source.map((block): Block => {
    switch (block.kind) {
      case 'paragraph':
      case 'heading':
        return { ...block, inline: mapInline(block.inline, change) };
      case 'list':
        return {
          ...block,
          items: block.items.map((item) => ({ ...item, blocks: mapText(item.blocks, change) })),
        };
      case 'quote':
        return { ...block, blocks: mapText(block.blocks, change) };
      case 'table':
        return {
          ...block,
          header: block.header.map((cell) => mapInline(cell, change)),
          rows: block.rows.map((row) => row.map((cell) => mapInline(cell, change))),
        };
      default:
        return block;
    }
  });
}
