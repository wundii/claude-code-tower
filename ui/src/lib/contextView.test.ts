import { describe, expect, it } from 'vitest';
import {
  byServer,
  cellText,
  coloursOf,
  fileOf,
  kindOf,
  nextSort,
  onDemand,
  sectionOf,
  sectionsOf,
  shareText,
  sortedRows,
  textOf,
} from './contextView';

describe('contextView', () => {
  it('knows the names Claude Code gives categories and sections', () => {
    expect(textOf('System prompt')).toBe('context.category.system_prompt');
    expect(textOf('MCP Tools')).toBe('context.category.mcp_tools');
    expect(textOf('Memory Files')).toBe('context.category.memory_files');
    expect(textOf('Something new')).toBeNull();
  });

  it('gives free space and the buffer no colour of their own', () => {
    const categories = [
      { name: 'Messages', tokens: 1, permille: 1 },
      { name: 'Free space', tokens: 1, permille: 1 },
      { name: 'Autocompact buffer', tokens: 1, permille: 1 },
      { name: 'Skills', tokens: 1, permille: 1 },
    ];

    expect(categories.map(kindOf)).toEqual(['used', 'free', 'buffer', 'used']);
    const colours = coloursOf(categories);
    expect(colours[1]).toBe('transparent');
    expect(colours[0]).not.toBe(colours[3]);
  });

  it('writes tokens in a table short and keeps a guess a guess', () => {
    expect(cellText('Tokens', '2900', 'de')).toBe('2,9k');
    expect(cellText('Tokens', '~60', 'de')).toBe('~60');
    expect(cellText('Path', '/a/b.md', 'de')).toBe('/a/b.md');
    expect(shareText(124, 'de')).toBe('12,4 %');
  });
});

describe('contextView, the tables', () => {
  const mcp = {
    title: 'MCP Tools',
    columns: ['Tool', 'Server', 'Tokens'],
    rows: [
      ['a', 'eins', '100'],
      ['b', 'zwei', '900'],
      ['c', 'eins', '~50'],
    ],
  };
  const memory = {
    title: 'Memory Files',
    columns: ['Type', 'Path', 'Tokens'],
    rows: [['User', '/home/me/.claude/CLAUDE.md', '280']],
  };
  const skills = {
    title: 'Skills',
    columns: ['Skill', 'Source', 'Tokens'],
    rows: [['pdf', 'x', '~1']],
  };

  it('finds the section of a category, also of the deferred MCP tools', () => {
    const category = (name: string) => ({ name, tokens: 1, permille: 1 });

    expect(sectionOf(category('MCP tools (deferred)'), [memory, mcp])).toBe(mcp);
    expect(sectionOf(category('Memory files'), [memory, mcp])).toBe(memory);
    expect(sectionOf(category('Messages'), [memory, mcp])).toBeNull();
  });

  it("adds the session's own tools as a section, without those of MCP servers (KI12)", () => {
    const category = (name: string) => ({ name, tokens: 1, permille: 1 });
    const usage = {
      model: null,
      tokens: 1,
      limit: 2,
      categories: [category('System tools (deferred)'), category('MCP tools (deferred)')],
      sections: [mcp],
      tools: ['Bash', 'mcp__eins__a', 'Read'],
    };

    const sections = sectionsOf(usage);

    expect(sections[1]).toEqual({
      title: 'System tools',
      columns: ['Tool'],
      rows: [['Bash'], ['Read']],
    });
    expect(sectionOf(category('System tools (deferred)'), sections)).toBe(sections[1]);
    expect(onDemand(mcp, usage.categories)).toBe(true);
    expect(onDemand(mcp, [category('MCP tools')])).toBe(false);
    expect(sectionsOf({ ...usage, tools: [] })).toEqual([mcp]);
  });

  it('sorts by tokens, the most first, then the other way, then as Claude Code had it', () => {
    let sort = nextSort(null, 2, 'Tokens');
    expect(sortedRows(mcp, sort).map((row) => row[0])).toEqual(['b', 'a', 'c']);
    sort = nextSort(sort, 2, 'Tokens');
    expect(sortedRows(mcp, sort).map((row) => row[0])).toEqual(['c', 'a', 'b']);
    expect(nextSort(sort, 2, 'Tokens')).toBeNull();
  });

  it('groups the MCP tools by server, the heaviest first, with their sum', () => {
    const groups = byServer(mcp, mcp.rows)!;

    expect(groups.map((group) => [group.name, group.tokens, group.rows.length])).toEqual([
      ['zwei', 900, 1],
      ['eins', 150, 2],
    ]);
    expect(byServer(memory, memory.rows)).toBeNull();
  });

  it('knows the file of a memory file and of a skill', () => {
    expect(fileOf(memory, memory.rows[0]!, () => null)).toBe('/home/me/.claude/CLAUDE.md');
    expect(fileOf(skills, skills.rows[0]!, (name) => `/skills/${name}/SKILL.md`)).toBe(
      '/skills/pdf/SKILL.md',
    );
    expect(fileOf(mcp, mcp.rows[0]!, () => '/x')).toBeNull();
  });
});
