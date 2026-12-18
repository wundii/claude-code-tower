// Strg+Klick on a name jumps to its definition (spec 0035, S1 to S5). Who shows files
// provides how: the definitions come from the language server, the jump goes to the viewer.

import { getContext, setContext } from 'svelte';
import type { CodePlace } from './bridge';

/** A place in a file, without the text of its line. */
export type CodeSpot = Pick<CodePlace, 'path' | 'line' | 'column'>;

export interface CodeJump {
  /** Where the name at a place of a file is defined; lines and columns count from 0. */
  definitions(path: string, line: number, column: number): Promise<CodePlace[]>;
  /** Shows the definition, coming from a place of a file of a project. */
  jump(from: CodeSpot, to: CodeSpot, projectPath: string | null): void;
}

export const CODE_JUMP = Symbol('code jump');

export function provideCodeJump(jump: CodeJump): void {
  setContext(CODE_JUMP, jump);
}

/** How to jump, or `null` where nothing provides it. */
export function codeJump(): CodeJump | null {
  return getContext<CodeJump | undefined>(CODE_JUMP) ?? null;
}
