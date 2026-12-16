// The commands a field to write in offers while a message starts with `/`: which fit what is
// typed, which one is marked, and the keys that go through them.

import type { SlashCommand } from './bridge';
import { matching, typedCommand, withCommand } from './slashCommands';

export class SlashOffer {
  /** The user closed the list with Escape; it stays closed until the text changes. */
  #dismissed = $state(false);
  #marked = $state(0);
  readonly #read: () => string;
  readonly #write: (text: string) => void;
  readonly #commands: () => SlashCommand[];

  /** `write` puts a text into the field in place of what stands there. */
  constructor(read: () => string, write: (text: string) => void, commands: () => SlashCommand[]) {
    this.#read = read;
    this.#write = write;
    this.#commands = commands;
  }

  /** What the user has typed of a command's name, or `null` if it is no command. */
  get typed(): string | null {
    return typedCommand(this.#read());
  }

  /** The commands to offer. Empty if the list is closed. */
  get shown(): SlashCommand[] {
    const typed = this.typed;
    if (typed === null || this.#dismissed) return [];

    return matching(this.#commands(), typed);
  }

  get marked(): number {
    return Math.max(0, Math.min(this.#marked, this.shown.length - 1));
  }

  /** The text changed: the list opens again, with the first command marked. */
  textChanged(): void {
    this.#dismissed = false;
    this.#marked = 0;
  }

  pick(command: SlashCommand): void {
    this.#write(withCommand(command));
    this.#marked = 0;
  }

  /** Handles the keys of the list. Says whether the key was one of them. */
  onKey(event: KeyboardEvent): boolean {
    const shown = this.shown;
    const command = shown[this.marked];
    if (command === undefined || event.ctrlKey || event.altKey || event.metaKey) return false;

    switch (event.key) {
      case 'ArrowDown':
        this.#marked = (this.marked + 1) % shown.length;
        break;
      case 'ArrowUp':
        this.#marked = (this.marked - 1 + shown.length) % shown.length;
        break;
      case 'Tab':
        this.pick(command);
        break;
      case 'Enter':
        // A name that is typed out in full is taken as it is.
        if (event.shiftKey || command.name === this.typed) return false;
        this.pick(command);
        break;
      case 'Escape':
        this.#dismissed = true;
        break;
      default:
        return false;
    }

    event.preventDefault();
    return true;
  }
}
