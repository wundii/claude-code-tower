// Finding a command or a skill while the user types a message that starts with `/`.

import type { SlashCommand } from './bridge';

/** How many commands the list offers at once. */
export const MOST_OFFERED = 50;

/**
 * What the user has typed of a command's name so far: the text after the slash. `null` if
 * the text is no command that is still being named, e.g. once a blank follows the name.
 */
export function typedCommand(draft: string): string | null {
  if (!draft.startsWith('/')) return null;

  const typed = draft.slice(1);
  return /\s/.test(typed) ? null : typed;
}

/**
 * The commands that fit what was typed, the best first: a name that starts with it, then a
 * name with a part that starts with it (`ping` finds `esdb:ping`), then a name that has it
 * anywhere, then a description that has it. Within each group Claude Code's order stays.
 */
export function matching(commands: SlashCommand[], typed: string): SlashCommand[] {
  const wanted = typed.toLowerCase();
  if (wanted === '') return commands.slice(0, MOST_OFFERED);

  const groups: SlashCommand[][] = [[], [], [], []];
  for (const command of commands) {
    const name = command.name.toLowerCase();

    if (name.startsWith(wanted)) groups[0]!.push(command);
    else if (name.split(/[:\-_]/).some((part) => part.startsWith(wanted))) groups[1]!.push(command);
    else if (name.includes(wanted)) groups[2]!.push(command);
    else if (command.description?.toLowerCase().includes(wanted)) groups[3]!.push(command);
  }

  return groups.flat().slice(0, MOST_OFFERED);
}

/**
 * A message that runs a command, in two parts: the name without its slash, and all that
 * follows it, blanks included. `null` for any other message, also one that starts with a path.
 */
export function splitCommand(text: string): { name: string; rest: string } | null {
  const found = /^\/([\p{L}\d][\p{L}\d:._-]*)(?=\s|$)([^]*)$/u.exec(text);

  return found ? { name: found[1]!, rest: found[2]! } : null;
}

/** The command a message runs: the one whose name follows the slash at its start. */
export function commandOf(text: string, commands: SlashCommand[]): SlashCommand | null {
  const name = /^\/(\S+)/.exec(text.trim())?.[1];

  return commands.find((command) => command.name === name) ?? null;
}

/**
 * Whether the message runs in a real terminal: its command has a menu of its own there. A
 * command with a fixed choice (`/model`) needs the menu only when no choice was typed.
 */
export function needsTerminal(text: string, commands: SlashCommand[]): boolean {
  const command = commandOf(text, commands);
  if (!command?.terminal) return false;

  const hasChoice = text.trim().includes(' ');
  return !((command.arguments ?? []).length > 0 && hasChoice);
}

/** The command of Tower's own a message runs: Tower does it itself, no session gets it. */
export function towerCommand(text: string, commands: SlashCommand[]): SlashCommand | null {
  const command = commandOf(text, commands);

  return command?.tower ? command : null;
}

/** The message with the command picked: its name, ready for arguments. */
export function withCommand(command: SlashCommand): string {
  return `/${command.name} `;
}
