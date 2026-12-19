// What the dialog of the context shows (spec 0040): the names of Claude Code's categories and
// sections in the language of Tower, and a colour for each category.

import type { ContextCategory, ContextSection, ContextUsage, Locale, TextKey } from './bridge';
import { tokenText } from './workflowView';

/** The categories Claude Code names, by their name there. */
const CATEGORY_TEXT: Record<string, TextKey> = {
  'system prompt': 'context.category.system_prompt',
  'system tools': 'context.category.system_tools',
  'system tools (deferred)': 'context.category.system_tools_deferred',
  'mcp tools': 'context.category.mcp_tools',
  'mcp tools (deferred)': 'context.category.mcp_tools_deferred',
  'mcp server instructions': 'context.category.mcp_instructions',
  'custom agents': 'context.category.custom_agents',
  'memory files': 'context.category.memory_files',
  skills: 'context.category.skills',
  messages: 'context.category.messages',
  'free space': 'context.category.free_space',
  'autocompact buffer': 'context.category.autocompact_buffer',
};

/** The key of a name Claude Code gives a category or a section, or `null` for one Tower does not know. */
export function textOf(name: string): TextKey | null {
  return CATEGORY_TEXT[name.trim().toLowerCase()] ?? null;
}

/** What is no content: the room that is left, and what is kept free for compacting. */
export type CategoryKind = 'used' | 'free' | 'buffer';

export function kindOf(category: ContextCategory): CategoryKind {
  const key = textOf(category.name);
  if (key === 'context.category.free_space') return 'free';
  if (key === 'context.category.autocompact_buffer') return 'buffer';
  return 'used';
}

/** Colours for the categories with content, in their order; they repeat after the last. */
const COLOURS = [
  'var(--color-brand-primary)',
  'var(--color-brand-primary-end)',
  'var(--color-brand-highlight)',
  'var(--color-signal-working)',
  'var(--color-brand-secondary)',
  'var(--color-feedback-success)',
  'var(--color-feedback-error)',
  // Mixed, so that no hue comes twice: the theme has fewer than there are categories.
  'color-mix(in srgb, var(--color-brand-highlight) 50%, var(--color-feedback-success))',
  'color-mix(in srgb, var(--color-brand-secondary) 50%, var(--color-brand-primary))',
];

/** The colour of each category, by its place among them. */
export function coloursOf(categories: ContextCategory[]): string[] {
  let next = 0;
  return categories.map((category) => {
    const kind = kindOf(category);
    if (kind === 'free') return 'transparent';
    if (kind === 'buffer') return 'var(--color-text-faint)';
    return COLOURS[next++ % COLOURS.length]!;
  });
}

/** A cell of a column `Tokens`: `1200` as `1,2k`, `~60` stays `~60`. Others as they are. */
export function cellText(column: string, cell: string, locale: Locale): string {
  if (column !== 'Tokens') return cell;
  const about = cell.startsWith('~') ? '~' : '';
  const tokens = Number(cell.slice(about.length));
  if (!Number.isFinite(tokens) || cell.slice(about.length) === '') return cell;

  return `${about}${tokenText(tokens, locale) || '0'}`;
}

/** A share in tenths of a percent, as `12,4 %`. */
export function shareText(permille: number, locale: Locale): string {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(permille / 10)} %`;
}

/** The section Tower adds with the session's own tools, under the name of their category. */
export const TOOLS_SECTION = 'System tools';

/** The tools of MCP servers, which have their own section with tokens. */
const MCP_TOOL = /^mcp__/;

/**
 * The sections of the answer, and after them the session's own tools by name (KI12): the
 * start line of the session names them, `/context` only counts them.
 */
export function sectionsOf(usage: ContextUsage): ContextSection[] {
  const own = usage.tools.filter((name) => !MCP_TOOL.test(name));
  if (own.length === 0) return usage.sections;

  return [
    ...usage.sections,
    { title: TOOLS_SECTION, columns: ['Tool'], rows: own.map((name) => [name]) },
  ];
}

/** A category that also stands for the section of another, e.g. the deferred MCP tools. */
const SAME_SECTION: Partial<Record<TextKey, TextKey>> = {
  'context.category.mcp_tools_deferred': 'context.category.mcp_tools',
  'context.category.system_tools_deferred': 'context.category.system_tools',
};

/** The tokens of the first category with the key, or 0 if there is none. */
export function categoryTokens(categories: ContextCategory[], key: TextKey): number {
  return categories.find((category) => textOf(category.name) === key)?.tokens ?? 0;
}

/** Whether Claude Code loads the tools of a section only when they are needed (KI12). */
export function onDemand(section: ContextSection, categories: ContextCategory[]): boolean {
  return (
    textOf(section.title) === 'context.category.mcp_tools' &&
    categoryTokens(categories, 'context.category.mcp_tools_deferred') > 0
  );
}

/** The section that lists what a category holds, e.g. the MCP tools; `null` for none. */
export function sectionOf(
  category: ContextCategory,
  sections: ContextSection[],
): ContextSection | null {
  const key = textOf(category.name);
  if (key === null) return null;
  const wanted = SAME_SECTION[key] ?? key;

  return sections.find((section) => textOf(section.title) === wanted) ?? null;
}

/** The tokens of a cell of a column `Tokens`, `~` or not. */
function tokensOf(cell: string | undefined): number {
  const tokens = Number((cell ?? '').replace('~', ''));
  return Number.isFinite(tokens) ? tokens : 0;
}

/** How a table is sorted: by a column, the largest or the last first. `null` keeps Claude Code's order. */
export interface TableSort {
  column: number;
  down: boolean;
}

/** The next sort after a click on a column: tokens begin with the most, text from A. */
export function nextSort(sort: TableSort | null, column: number, name: string): TableSort | null {
  const first = name === 'Tokens';
  if (sort?.column !== column) return { column, down: first };
  if (sort.down === first) return { column, down: !first };
  return null;
}

export function sortedRows(section: ContextSection, sort: TableSort | null): string[][] {
  if (sort === null) return section.rows;
  const byTokens = section.columns[sort.column] === 'Tokens';
  const sorted = [...section.rows].sort((a, b) =>
    byTokens
      ? tokensOf(a[sort.column]) - tokensOf(b[sort.column])
      : (a[sort.column] ?? '').localeCompare(b[sort.column] ?? ''),
  );
  return sort.down ? sorted.reverse() : sorted;
}

/** The rows of a table by the value of a column, e.g. the MCP tools by server, with their tokens. */
export interface RowGroup {
  name: string;
  rows: string[][];
  tokens: number;
}

/** Groups by the column `Server`, if the table has one; otherwise `null`. */
export function byServer(section: ContextSection, rows: string[][]): RowGroup[] | null {
  const server = section.columns.indexOf('Server');
  const tokens = section.columns.indexOf('Tokens');
  if (server < 0) return null;

  const groups = new Map<string, RowGroup>();
  for (const row of rows) {
    const name = row[server] ?? '';
    const group = groups.get(name) ?? { name, rows: [], tokens: 0 };
    group.rows.push(row);
    group.tokens += tokens < 0 ? 0 : tokensOf(row[tokens]);
    groups.set(name, group);
  }
  return [...groups.values()].sort((a, b) => b.tokens - a.tokens);
}

/**
 * The file a row is about, to be looked at: the path of a memory file, the file of a skill.
 * `null` where there is none.
 */
export function fileOf(
  section: ContextSection,
  row: string[],
  skillFile: (name: string) => string | null,
): string | null {
  const path = section.columns.indexOf('Path');
  if (path >= 0) return row[path]?.startsWith('/') ? row[path]! : null;
  if (textOf(section.title) === 'context.category.skills') {
    const skill = section.columns.indexOf('Skill');
    return skillFile(row[Math.max(skill, 0)] ?? '');
  }
  return null;
}
