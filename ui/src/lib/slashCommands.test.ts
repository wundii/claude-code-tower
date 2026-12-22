import { describe, expect, it } from 'vitest';
import type { SlashCommand } from './bridge';
import {
  commandOf,
  matching,
  needsTerminal,
  towerCommand,
  typedCommand,
  withCommand,
  splitCommand,
} from './slashCommands';

function command(name: string, description: string | null = null): SlashCommand {
  return {
    name,
    description,
    skill: description !== null,
    terminal: false,
    tower: false,
    arguments: [],
  };
}

const commands = [
  command('compact'),
  command('model'),
  command('esdb:ping', 'Checks the store'),
  command('review-pr', 'Reviews a pull request for model mistakes'),
  command('remodel'),
];

function names(typed: string): string[] {
  return matching(commands, typed).map((found) => found.name);
}

describe('typedCommand', () => {
  it('gives what stands after the slash', () => {
    expect(typedCommand('/mo')).toBe('mo');
    expect(typedCommand('/')).toBe('');
  });

  it('is nothing for a message that is no command', () => {
    expect(typedCommand('')).toBeNull();
    expect(typedCommand('Hallo /model')).toBeNull();
  });

  it('is over once the name is followed by a blank or a new line', () => {
    expect(typedCommand('/model opus')).toBeNull();
    expect(typedCommand('/model\n')).toBeNull();
  });
});

describe('matching', () => {
  it('offers all commands as long as nothing is typed', () => {
    expect(names('')).toEqual(commands.map((each) => each.name));
  });

  it('puts names that start with what was typed first, then parts, then the rest', () => {
    expect(names('mo')).toEqual(['model', 'remodel', 'review-pr']);
  });

  it('finds a command of a plugin by the name after the colon', () => {
    expect(names('ping')).toEqual(['esdb:ping']);
  });

  it('finds a skill by a word of its description', () => {
    expect(names('store')).toEqual(['esdb:ping']);
  });

  it('does not care about upper and lower case', () => {
    expect(names('COMP')).toEqual(['compact']);
  });

  it('finds nothing for a name nobody has', () => {
    expect(names('zzz')).toEqual([]);
  });
});

describe('commandOf', () => {
  it('finds the command a message runs, with or without arguments', () => {
    expect(commandOf('/model opus', commands)?.name).toBe('model');
    expect(commandOf('  /compact', commands)?.name).toBe('compact');
  });

  it('finds nothing in a message that runs no known command', () => {
    expect(commandOf('Hallo /model', commands)).toBeNull();
    expect(commandOf('/mod', commands)).toBeNull();
  });
});

describe('needsTerminal', () => {
  const withMenu = [
    { ...command('mcp'), terminal: true },
    { ...command('model'), terminal: true, arguments: ['opus'] },
    command('compact'),
  ];

  it('sends a command with a menu of its own to the terminal', () => {
    expect(needsTerminal('/mcp', withMenu)).toBe(true);
    expect(needsTerminal('/model', withMenu)).toBe(true);
  });

  it('keeps a command whose choice was typed, and every other message, in Tower', () => {
    expect(needsTerminal('/model opus', withMenu)).toBe(false);
    expect(needsTerminal('/compact', withMenu)).toBe(false);
    expect(needsTerminal('Hallo', withMenu)).toBe(false);
  });
});

describe('towerCommand', () => {
  const withOwn = [{ ...command('claude:account'), tower: true }, command('compact')];

  it('finds the command of Tower a message runs', () => {
    expect(towerCommand('/claude:account', withOwn)?.name).toBe('claude:account');
    expect(towerCommand('/claude:account ', withOwn)?.name).toBe('claude:account');
  });

  it('leaves every other command and message to the session', () => {
    expect(towerCommand('/compact', withOwn)).toBeNull();
    expect(towerCommand('Zeig mir /claude:account', withOwn)).toBeNull();
  });
});

describe('withCommand', () => {
  it('writes the name, ready for arguments', () => {
    expect(withCommand(command('esdb:ping'))).toBe('/esdb:ping ');
  });
});

describe('splitCommand', () => {
  it('parts the name from what follows and leaves the text whole', () => {
    expect(splitCommand('/release')).toEqual({ name: 'release', rest: '' });
    expect(splitCommand('/p:plan eins\nzwei')).toEqual({ name: 'p:plan', rest: ' eins\nzwei' });
  });

  it('takes no path and no plain text for a command', () => {
    expect(splitCommand('/home/me/datei.txt ansehen')).toBeNull();
    expect(splitCommand('Ruf /release auf')).toBeNull();
    expect(splitCommand('/ allein')).toBeNull();
  });
});
