// Whether a dictated text is sent at once or only put into the message (spec 0022, D1 and
// D4). The UI keeps it itself, like the key to dictate with.
import type { Kept } from './kept';
import { KeptSwitch } from './keptSwitch.svelte';

export class DictationSendingState extends KeptSwitch {
  constructor(kept?: Kept) {
    super('dictation-send-at-once', false, kept);
  }

  get atOnce(): boolean {
    return this.on;
  }
}
