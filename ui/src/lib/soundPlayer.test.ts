import { describe, expect, it } from 'vitest';
import type { AudioFile } from './bridge';
import { peaksOf, type DecodedSound, type SoundEngine } from './soundEngine';
import { SoundDesk, SoundPlayerState } from './soundPlayer.svelte';

/** An engine without sound: it writes down what is heard, and time stands still. */
class SilentEngine implements SoundEngine {
  heard: { data: string; from: number; volume: number; end: () => void }[] = [];

  async decode(data: string): Promise<DecodedSound> {
    if (data === 'broken') throw new Error('no sound');
    return { duration: 4, peaks: [1], buffer: data as unknown as AudioBuffer };
  }

  play(sound: DecodedSound, from: number, volume: number, onEnd: () => void) {
    const entry = { data: sound.buffer as unknown as string, from, volume, end: onEnd };
    this.heard.push(entry);
    return {
      position: () => from + 1,
      setVolume: (next: number) => void (entry.volume = next),
      stop: () => void this.heard.splice(this.heard.indexOf(entry), 1),
    };
  }
}

const load = async (file: string): Promise<AudioFile> =>
  file === 'gone' ? { kind: 'missing' } : { kind: 'sound', data: file };

function setup(...files: string[]) {
  const engine = new SilentEngine();
  const desk = new SoundDesk(engine);
  const player = (names: string[]) =>
    new SoundPlayerState(
      names.map((file) => ({ title: file, file })),
      desk,
      load,
    );
  return { engine, desk, first: player(files), second: player(['other']) };
}

describe('a player of sounds', () => {
  it('knows its sounds once it is open, and why one cannot be played', async () => {
    const { first, engine } = setup('bell', 'gone', 'broken');

    await first.open();

    expect(first.factsOf(0)).toEqual({ duration: 4, peaks: [1] });
    expect(first.factsOf(1)).toEqual({ problem: 'sound.missing' });
    expect(first.factsOf(2)).toEqual({ problem: 'sound.broken' });
    expect(engine.heard).toEqual([]);
  });

  it('pauses where it is and plays on from there', async () => {
    const { first, engine } = setup('bell');
    await first.toggle();

    await first.toggle();
    expect(first.playing).toBe(false);
    await first.toggle();

    expect(engine.heard.map(({ from }) => from)).toEqual([1]);
  });

  it('plays another sound of the list from its beginning', async () => {
    const { first, engine } = setup('bell', 'wood');
    await first.toggle();

    await first.choose(1);

    expect(engine.heard).toMatchObject([{ data: 'wood', from: 0 }]);
  });

  it('plays only the last one of two quick choices', async () => {
    const { first, engine } = setup('bell', 'wood', 'drop');

    await Promise.all([first.choose(1), first.choose(2)]);

    expect(engine.heard.map(({ data }) => data)).toEqual(['drop']);
  });

  it('stands at the beginning again after the end', async () => {
    const { first, engine } = setup('bell');
    first.seek(3);
    await first.toggle();

    engine.heard[0]?.end();

    expect(first.playing).toBe(false);
    expect(first.position).toBe(0);
  });

  it('falls silent when another player begins or when it is gone', async () => {
    const { first, second, engine } = setup('bell');
    await first.toggle();

    await second.toggle();
    expect(engine.heard.map(({ data }) => data)).toEqual(['other']);
    second.close();

    expect(engine.heard).toEqual([]);
  });

  it('plays on when the file it plays is opened, and anew once it is rewritten', async () => {
    const { first, engine } = setup('bell', 'wood');
    const folder = first.sounds;
    await first.follow(folder, 'bell', 1);
    await first.choose(1);

    await first.follow([{ title: 'a', file: 'a' }, ...folder], 'wood', 1);
    expect(first.playing).toBe(true);
    expect(first.chosen).toBe(2);
    await first.follow(folder, 'wood', 2);

    expect(engine.heard).toEqual([]);
    expect(first.chosen).toBe(1);
  });

  it('reads only the opened file of a folder', async () => {
    const { first } = setup('bell', 'wood');

    await first.follow(first.sounds, 'wood', 1);

    expect(first.factsOf(0)).toBeNull();
    expect(first.factsOf(1)).toEqual({ duration: 4, peaks: [1] });
  });

  it('is as loud as the desk says, and as loud as before after it was muted', async () => {
    const { first, desk, engine } = setup('bell');
    await first.toggle();
    desk.setVolume(0.4);

    desk.toggleMute();
    expect(engine.heard[0]?.volume).toBe(0);
    desk.toggleMute();

    expect(engine.heard[0]?.volume).toBe(0.4);
  });
});

describe('the peaks of a sound', () => {
  it('say how loud each part is, measured by the loudest', () => {
    expect(peaksOf(new Float32Array([0, 0.25, -0.5, 0.1]), 2)).toEqual([0.5, 1]);
    expect(peaksOf(new Float32Array(4), 2)).toEqual([0, 0]);
  });
});
