// How the players of an answer reach the files and the audio engine (spec 0051); who shows
// answers provides it. Where nothing is provided, an `audio` block stays code.

import { getContext, setContext } from 'svelte';
import type { AudioFile } from './bridge';
import type { SoundDesk } from './soundPlayer.svelte';

export interface Sounds {
  load(file: string): Promise<AudioFile>;
  desk: SoundDesk;
}

/** Where it is kept for the Markdown below; tests hand it in under it. */
export const SOUNDS = Symbol('sounds');

export function provideSounds(sounds: Sounds): void {
  setContext(SOUNDS, sounds);
}

export function soundsOfAnswers(): Sounds | undefined {
  return getContext<Sounds | undefined>(SOUNDS);
}
