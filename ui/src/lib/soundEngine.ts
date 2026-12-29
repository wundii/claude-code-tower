// Decodes sound files and plays them through the window's audio engine (spec 0051).

/** A decoded sound. `peaks` say how loud its parts are, from 0 to 1, the loudest part 1. */
export interface DecodedSound {
  /** In seconds. */
  duration: number;
  peaks: number[];
  buffer: AudioBuffer;
}

/** A sound that is playing. */
export interface PlayingSound {
  /** Where it is, in seconds. */
  position(): number;
  setVolume(volume: number): void;
  stop(): void;
}

/** What plays sounds; tests hand in a silent one. */
export interface SoundEngine {
  /** Fails if the bytes are no sound the window can play. */
  decode(base64: string): Promise<DecodedSound>;
  /** Plays from `from` seconds on and says when the end is reached; not when it is stopped. */
  play(sound: DecodedSound, from: number, volume: number, onEnd: () => void): PlayingSound;
}

/** Into how many parts a sound is divided for its waveform. */
const PARTS = 400;
/** The rate sounds are decoded at. */
const RATE = 44100;

/** How loud each part of the samples is, the loudest part 1. Silence stays 0. */
export function peaksOf(samples: Float32Array, parts = PARTS): number[] {
  const peaks = Array.from({ length: parts }, (_, part) => {
    const from = Math.floor((part * samples.length) / parts);
    const to = Math.floor(((part + 1) * samples.length) / parts);
    let peak = 0;
    for (let index = from; index < to; index += 1) {
      peak = Math.max(peak, Math.abs(samples[index] ?? 0));
    }
    return peak;
  });
  const loudest = Math.max(...peaks);

  return loudest === 0 ? peaks : peaks.map((peak) => peak / loudest);
}

export class WebSoundEngine implements SoundEngine {
  #context: AudioContext | null = null;
  #playing = 0;

  async decode(base64: string): Promise<DecodedSound> {
    const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
    // Decoding needs no sound device: the one for playing opens with the first click.
    const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes.buffer);

    return { duration: buffer.duration, peaks: peaksOf(buffer.getChannelData(0)), buffer };
  }

  play(sound: DecodedSound, from: number, volume: number, onEnd: () => void): PlayingSound {
    this.#context ??= new AudioContext();
    const context = this.#context;
    const source = context.createBufferSource();
    const loudness = context.createGain();
    source.buffer = sound.buffer;
    loudness.gain.value = volume;
    source.connect(loudness).connect(context.destination);

    let over = false;
    const finish = (): void => {
      over = true;
      source.disconnect();
      loudness.disconnect();
      this.#playing -= 1;
      // Without a sound the device sleeps, so it takes no processor time.
      if (this.#playing === 0) void context.suspend();
    };
    source.onended = () => {
      if (over) return;
      finish();
      onEnd();
    };

    this.#playing += 1;
    void context.resume();
    const started = context.currentTime;
    source.start(0, from);

    return {
      position: () => Math.min(sound.duration, from + context.currentTime - started),
      setVolume: (next) => {
        loudness.gain.value = next;
      },
      stop: () => {
        if (over) return;
        source.stop();
        finish();
      },
    };
  }
}
