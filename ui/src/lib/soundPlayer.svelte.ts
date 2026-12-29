// The state of the players in the conversation (spec 0051).

import type { AudioFile, TextKey } from './bridge';
import type { NamedSound } from './soundBlock';
import type { DecodedSound, PlayingSound, SoundEngine } from './soundEngine';

/** What a player knows of a sound once it was read. */
export type SoundFacts = { duration: number; peaks: number[] } | { problem: TextKey };

const FIRST_VOLUME = 0.7;

/** What all players share: how loud they are, and that only one of them is heard. */
export class SoundDesk {
  readonly engine: SoundEngine;
  #volume = $state(FIRST_VOLUME);
  #muted = $state(false);
  #heard: SoundPlayerState | null = null;

  constructor(engine: SoundEngine) {
    this.engine = engine;
  }

  /** How loud sounds are right now, from 0 to 1. */
  get volume(): number {
    return this.#muted ? 0 : this.#volume;
  }

  setVolume(volume: number): void {
    this.#volume = volume;
    this.#muted = false;
    this.#heard?.followVolume();
  }

  /** Silence, or as loud as before. */
  toggleMute(): void {
    const silent = this.volume === 0;
    this.#muted = !silent;
    if (silent && this.#volume === 0) this.#volume = FIRST_VOLUME;
    this.#heard?.followVolume();
  }

  /** This player is heard from now on; the one before pauses. */
  take(player: SoundPlayerState): void {
    if (this.#heard !== player) this.#heard?.pause();
    this.#heard = player;
  }

  /** This player is gone. */
  release(player: SoundPlayerState): void {
    if (this.#heard === player) this.#heard = null;
  }
}

/** One player: the sounds of a block, the chosen one and where it is. */
export class SoundPlayerState {
  #sounds = $state.raw<NamedSound[]>([]);
  readonly #desk: SoundDesk;
  readonly #load: (file: string) => Promise<AudioFile>;

  /** What is known of the files, by their path. */
  #facts = $state.raw<Record<string, SoundFacts>>({});
  /** When the opened files were last written. */
  readonly #written: Record<string, number> = {};
  #chosen = $state(0);
  #position = $state(0);
  #playing = $state.raw<PlayingSound | null>(null);
  /** The chosen sound, ready to play. Only this one is kept in memory. */
  #ready: DecodedSound | null = null;
  /** Counts the wishes of the user: an answer to an older one is dropped. */
  #wish = 0;
  #closed = false;

  constructor(sounds: NamedSound[], desk: SoundDesk, load: (file: string) => Promise<AudioFile>) {
    this.#sounds = sounds;
    this.#desk = desk;
    this.#load = load;
  }

  get sounds(): NamedSound[] {
    return this.#sounds;
  }

  get chosen(): number {
    return this.#chosen;
  }

  get position(): number {
    return this.#position;
  }

  get playing(): boolean {
    return this.#playing !== null;
  }

  /** What is known of a sound, `null` while it was not read yet. */
  factsOf(index: number): SoundFacts | null {
    return this.#facts[this.#sounds[index]?.file ?? ''] ?? null;
  }

  /** Reads all sounds, one after the other, for their lengths and waveforms. */
  async open(): Promise<void> {
    for (const index of this.#sounds.keys()) {
      if (this.#closed) return;
      if (this.factsOf(index) !== null) continue;

      const sound = await this.#read(index);
      if (sound && index === this.#chosen) this.#ready ??= sound;
    }
  }

  /**
   * Shows an opened file among the sounds of its folder (KL13). One that is chosen already
   * plays on, unless it was written anew. Only this one is read: a folder may hold many.
   */
  async follow(sounds: NamedSound[], file: string, changed: number): Promise<void> {
    const chosen = this.#sounds[this.#chosen]?.file === file;
    const rewritten = (this.#written[file] ?? changed) !== changed;
    this.#written[file] = changed;
    this.#sounds = sounds;
    if (!chosen || rewritten) {
      this.pause();
      this.#position = 0;
      this.#ready = null;
    }
    this.#chosen = Math.max(
      0,
      sounds.findIndex((sound) => sound.file === file),
    );
    if (this.#ready || (chosen && !rewritten && this.factsOf(this.#chosen))) return;

    const wish = this.#wish;
    const sound = await this.#read(this.#chosen);
    if (wish === this.#wish && !this.#closed) this.#ready = sound;
  }

  async toggle(): Promise<void> {
    if (this.playing) this.pause();
    else await this.#play();
  }

  /** Takes another sound of the list and plays it from its beginning. */
  async choose(index: number): Promise<void> {
    this.pause();
    if (index !== this.#chosen) this.#ready = null;
    this.#chosen = index;
    this.#position = 0;
    await this.#play();
  }

  pause(): void {
    this.#wish += 1;
    if (!this.#playing) return;

    this.#position = this.#playing.position();
    this.#playing.stop();
    this.#playing = null;
  }

  /** Goes to a place, in seconds, and plays on if it was playing. */
  seek(position: number): void {
    const wasPlaying = this.playing;
    this.pause();
    this.#position = position;
    if (wasPlaying) void this.#play();
  }

  /** Reads anew where the sound is; the player asks for every picture it draws. */
  tick(): void {
    if (this.#playing) this.#position = this.#playing.position();
  }

  followVolume(): void {
    this.#playing?.setVolume(this.#desk.volume);
  }

  /** The player leaves the window: silence. */
  close(): void {
    this.#closed = true;
    this.pause();
    this.#ready = null;
    this.#desk.release(this);
  }

  async #play(): Promise<void> {
    this.#wish += 1;
    const wish = this.#wish;
    const sound = this.#ready ?? (await this.#read(this.#chosen));
    if (!sound || this.#closed || wish !== this.#wish) return;

    this.#ready = sound;
    this.#desk.take(this);
    this.#playing = this.#desk.engine.play(sound, this.#position, this.#desk.volume, () => {
      this.#playing = null;
      this.#position = 0;
    });
  }

  async #read(index: number): Promise<DecodedSound | null> {
    const sound = this.#sounds[index];
    if (!sound) return null;

    const file = await this.#load(sound.file).catch((): AudioFile => ({ kind: 'notAudio' }));
    if (file.kind !== 'sound') {
      this.#learn(sound.file, { problem: PROBLEMS[file.kind] });
      return null;
    }

    try {
      const decoded = await this.#desk.engine.decode(file.data);
      this.#learn(sound.file, { duration: decoded.duration, peaks: decoded.peaks });
      return decoded;
    } catch {
      this.#learn(sound.file, { problem: 'sound.broken' });
      return null;
    }
  }

  #learn(file: string, facts: SoundFacts): void {
    this.#facts = { ...this.#facts, [file]: facts };
  }
}

const PROBLEMS: Record<Exclude<AudioFile['kind'], 'sound'>, TextKey> = {
  missing: 'sound.missing',
  tooLarge: 'sound.too_large',
  notAudio: 'sound.broken',
};
