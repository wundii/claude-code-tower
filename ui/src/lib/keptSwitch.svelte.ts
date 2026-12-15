// Something of the display that is on or off. The UI keeps it itself across restarts.
import { KEEPS_NOTHING, type Kept } from './kept';

const ON = 'on';
const OFF = 'off';

export class KeptSwitch {
  #on = $state(false);
  readonly #name: string;
  readonly #kept: Kept;

  /** `usual` holds until the user chooses; `name` is what the choice is kept under. */
  constructor(name: string, usual: boolean, kept: Kept = KEEPS_NOTHING) {
    this.#name = name;
    this.#kept = kept;
    const choice = kept.read(name);
    this.#on = choice === ON || (choice !== OFF && usual);
  }

  get on(): boolean {
    return this.#on;
  }

  toggle(): void {
    this.#on = !this.#on;
    this.#kept.write(this.#name, this.#on ? ON : OFF);
  }
}

/** Whether the files a Bash command changed stand below its line (spec 0003, BD8). */
export function bashChangesSwitch(kept?: Kept): KeptSwitch {
  return new KeptSwitch('bash-changes', true, kept);
}
