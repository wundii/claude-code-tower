// The two soft tones of dictation (spec 0022): one when the microphone listens, one when the
// recording ends. Made by the window's audio engine, so no sound file is needed.

/** `wake` only gets the audio engine going: the window may let it sound only after the user
 *  pressed something, and the first tone comes a moment later. */
export type Chime = 'wake' | 'start' | 'end';

/** The notes of each tone, in hertz: up to begin, down to end. */
const NOTES: Record<Exclude<Chime, 'wake'>, [number, number]> = {
  start: [659.25, 987.77],
  end: [987.77, 659.25],
};

/** How loud a tone gets at most, of 1. Quiet: it is a hint, not an alarm. */
const VOLUME = 0.12;
/** How long one note sounds, in seconds, and how far apart the two begin. */
const NOTE_LENGTH = 0.22;
const NOTE_GAP = 0.09;

let context: AudioContext | null = null;

/** Plays a tone. Where the window has no audio engine, nothing happens. */
export function playChime(chime: Chime): void {
  if (typeof AudioContext !== 'function') return;

  context ??= new AudioContext();
  const audio = context;
  void audio.resume();
  if (chime === 'wake') return;

  const start = audio.currentTime + 0.01;

  NOTES[chime].forEach((frequency, index) => {
    const at = start + index * NOTE_GAP;
    const tone = audio.createOscillator();
    const loudness = audio.createGain();
    tone.type = 'sine';
    tone.frequency.value = frequency;
    // A quick rise and a long fall, like a small bell.
    loudness.gain.setValueAtTime(0, at);
    loudness.gain.linearRampToValueAtTime(VOLUME, at + 0.012);
    loudness.gain.exponentialRampToValueAtTime(0.0001, at + NOTE_LENGTH);
    tone.connect(loudness).connect(audio.destination);
    tone.start(at);
    tone.stop(at + NOTE_LENGTH + 0.02);
  });
}
