import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import AnswerText from './AnswerText.svelte';
import { createExampleBridge, type AudioFile } from './bridge';
import { FileViewState } from './fileView.svelte';
import FileViewer from './FileViewer.svelte';
import { createTranslate } from './i18n';
import type { SoundEngine } from './soundEngine';
import { SoundDesk } from './soundPlayer.svelte';
import { SOUNDS, type Sounds } from './sounds';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
// The test DOM never says that something comes into sight; without the observer all is.
vi.stubGlobal('IntersectionObserver', undefined);

const BLOCK =
  '```audio\n[{"title":"Glocke","file":"/a/bell.wav"},{"title":"Holz","file":"/a/gone.wav"}]\n```';

function silentSounds() {
  const play = vi.fn<SoundEngine['play']>(() => ({
    position: () => 0,
    setVolume: () => undefined,
    stop: () => undefined,
  }));
  const engine: SoundEngine = {
    decode: async () => ({ duration: 64.9999, peaks: [1], buffer: {} as AudioBuffer }),
    play,
  };
  const sounds: Sounds = {
    desk: new SoundDesk(engine),
    load: async (file): Promise<AudioFile> =>
      file.includes('gone') ? { kind: 'missing' } : { kind: 'sound', data: '' },
  };
  return { play, context: new Map([[SOUNDS, sounds]]) };
}

function setup(text = BLOCK, streaming = false) {
  const { play, context } = silentSounds();
  render(AnswerText, { props: { text, t, streaming }, context });
  return { play };
}

describe('an audio block in an answer', () => {
  it('is a player with a list, and plays with a click', async () => {
    const { play } = setup();
    expect(await screen.findByText('0:00 / 1:05')).toBeTruthy();
    expect(await screen.findByText(t('sound.missing'))).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: t('sound.play') }));

    expect(await screen.findByRole('button', { name: t('sound.pause') })).toBeTruthy();
    expect(play).toHaveBeenCalledOnce();
  });

  it('says why the chosen sound cannot be played', async () => {
    setup();
    await screen.findByText('0:00 / 1:05');

    await fireEvent.click(screen.getByRole('button', { name: /Holz/ }));

    expect((await screen.findByRole('status')).textContent).toBe(t('sound.missing'));
    const play = screen.getByRole<HTMLButtonElement>('button', { name: t('sound.play') });
    expect(play.disabled).toBe(true);
  });

  it('has no list for a single sound', async () => {
    setup('```audio\n{"title":"Glocke","file":"/a/bell.wav"}\n```');
    await screen.findByText('0:00 / 1:05');

    expect(screen.queryByRole('list')).toBeNull();
  });

  it('stays code while it is written and if it cannot be read', () => {
    setup(BLOCK, true);
    setup('```audio\nbell.wav\n```');

    expect(screen.queryByRole('button', { name: t('sound.play') })).toBeNull();
  });
});

describe('a sound file that is opened', () => {
  it('is a player that waits for a click', async () => {
    const { play, context } = silentSounds();
    const file = new FileViewState(createExampleBridge());
    await file.open('/work/sounds/bell.wav', null);

    render(FileViewer, { props: { file, locale: 'de', t }, context });

    expect(screen.getByRole('group', { name: 'bell.wav' })).toBeTruthy();
    expect(await screen.findByText('0:00 / 1:05')).toBeTruthy();
    expect(screen.queryByText(t('file.not_text'))).toBeNull();
    expect(play).not.toHaveBeenCalled();
  });

  it('plays another sound of the folder, and the viewer follows', async () => {
    const { play, context } = silentSounds();
    const file = new FileViewState(createExampleBridge());
    await file.open('/work/sounds/bell.wav', null);
    render(FileViewer, { props: { file, locale: 'de', t }, context });

    await fireEvent.click(screen.getByRole('button', { name: /bell-low\.wav/ }));

    expect(await screen.findByRole('heading', { name: 'bell-low.wav' })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('sound.pause') })).toBeTruthy();
    expect(play).toHaveBeenCalledOnce();
  });
});
