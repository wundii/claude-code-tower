<script lang="ts">
  // The sounds an answer names (spec 0051): the chosen one with its waveform, and a list of all
  // if there are several. The files are read once the player comes into sight. The same player
  // shows a sound file that is opened, with the others of its folder.
  import { onDestroy, tick, untrack } from 'svelte';
  import type { AudioFile } from './bridge';
  import Button from './Button.svelte';
  import type { Translate } from './i18n';
  import { whenInSight } from './inSight';
  import ListRow from './ListRow.svelte';
  import Slider from './Slider.svelte';
  import type { NamedSound } from './soundBlock';
  import { SoundPlayerState, type SoundDesk } from './soundPlayer.svelte';
  import Waveform from './Waveform.svelte';

  let {
    sounds,
    load,
    desk,
    opened,
    onchoose,
    t,
  }: {
    sounds: NamedSound[];
    load: (file: string) => Promise<AudioFile>;
    desk: SoundDesk;
    /** The file that is opened, if the sounds are those of its folder, and when it was written. */
    opened?: { file: string; changed: number };
    /** Another sound of the list was chosen; it plays already. */
    onchoose?: (file: string) => void;
    t: Translate;
  } = $props();

  const player = untrack(() => new SoundPlayerState(sounds, desk, load));
  onDestroy(() => player.close());

  let list = $state<HTMLUListElement>();

  // The opened file may change from outside, and the folder get new sounds.
  $effect(() => {
    if (!opened) return;
    const { file, changed } = opened;
    const all = sounds;
    untrack(() => void player.follow(all, file, changed));
  });

  // Keeps the chosen row of a long list in sight, without scrolling what is around the list.
  $effect(() => {
    void player.chosen;
    // The row is marked only once the list is drawn with the new choice.
    void tick().then(() => {
      const row = list?.querySelector('[aria-current="true"]');
      if (!list || !row) return;
      const at = row.getBoundingClientRect();
      const room = list.getBoundingClientRect();
      if (at.top < room.top) list.scrollTop += at.top - room.top;
      else if (at.bottom > room.bottom) list.scrollTop += at.bottom - room.bottom;
    });
  });

  function choose(index: number) {
    void player.choose(index);
    const file = player.sounds[index]?.file;
    if (file !== undefined) onchoose?.(file);
  }

  const facts = $derived(player.factsOf(player.chosen));
  const heard = $derived(facts && 'duration' in facts ? facts : null);
  const problem = $derived(facts && 'problem' in facts ? facts.problem : null);

  // While it plays, the place moves with every picture the window draws.
  $effect(() => {
    if (!player.playing) return;

    let frame = requestAnimationFrame(function follow() {
      player.tick();
      frame = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frame);
  });

  function clock(seconds: number): string {
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${`${whole % 60}`.padStart(2, '0')}`;
  }

  /** A length is rounded: decoded, two seconds may be a hair less. No sound takes no time. */
  const total = (duration: number) => clock(Math.max(1, Math.round(duration)));

  function lengthOf(index: number): string {
    const known = player.factsOf(index);
    if (known === null) return '';
    return 'problem' in known ? t(known.problem) : total(known.duration);
  }

  const failed = (index: number) => 'problem' in (player.factsOf(index) ?? {});
</script>

<div
  class="frame"
  role="group"
  aria-label={player.sounds[player.chosen]?.title}
  use:whenInSight={() => {
    if (!opened) void player.open();
  }}
>
  <div class="head">
    <svg class="mark" aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
      <path d="M5 0L10 5L5 10L0 5z" fill="currentColor" />
    </svg>
    <span class="title" title={player.sounds[player.chosen]?.file}>
      {player.sounds[player.chosen]?.title}
    </span>
    {#if problem}
      <span class="time failed" role="status">{t(problem)}</span>
    {:else if heard}
      <span class="time">{clock(player.position)} / {total(heard.duration)}</span>
    {/if}
    <Button
      variant="quiet"
      icon
      label={t(desk.volume === 0 ? 'sound.unmute' : 'sound.mute')}
      onclick={() => desk.toggleMute()}
    >
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
        <path
          d={desk.volume === 0
            ? 'M1.5 5h2L7 2v10L3.5 9h-2zM9.5 5l3.5 4M13 5l-3.5 4'
            : 'M1.5 5h2L7 2v10L3.5 9h-2zM9.5 5a3 3 0 0 1 0 4M11.5 3a6 6 0 0 1 0 8'}
          stroke="currentColor"
          stroke-width="1.5"
        />
      </svg>
    </Button>
    <Slider
      class="volume"
      label={t('sound.volume')}
      value={desk.volume}
      onchange={(volume) => desk.setVolume(volume)}
    />
  </div>

  <div class="stage">
    <Button
      size="lg"
      icon
      label={t(player.playing ? 'sound.pause' : 'sound.play')}
      disabled={heard === null}
      onclick={() => void player.toggle()}
    >
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="currentColor">
        <path d={player.playing ? 'M3 2h3v10H3zM8 2h3v10H8z' : 'M4 2v10l8-5z'} />
      </svg>
    </Button>
    <Waveform
      peaks={heard?.peaks ?? []}
      duration={heard?.duration ?? 0}
      position={player.position}
      label={t('sound.position')}
      spoken={t('sound.time', {
        at: clock(player.position),
        length: total(heard?.duration ?? 0),
      })}
      disabled={heard === null}
      onseek={(position) => player.seek(position)}
    />
  </div>

  {#if player.sounds.length > 1}
    <ul bind:this={list}>
      {#each player.sounds as sound, index (index)}
        <li>
          <ListRow
            size="md"
            aria-current={index === player.chosen}
            title={sound.file}
            onclick={() => choose(index)}
          >
            <span class="number">{index + 1}</span>
            <span class="grow">{sound.title}</span>
            <span class="time" class:failed={failed(index)}>{lengthOf(index)}</span>
          </ListRow>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .frame {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: var(--conversation-width, 100%);
    max-width: 100%;
    max-height: 100%;
    overflow: hidden;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    container-type: inline-size;
  }

  .head {
    display: flex;
    gap: var(--space-10);
    flex: none;
    align-items: center;
    height: 38px;
    padding: 0 var(--space-12);
    font-size: var(--font-size-sm);
    background: var(--color-surface-raised);
    border-bottom: 1px solid var(--color-surface-line-strong);
    user-select: none;
  }

  .mark {
    flex: none;
    color: var(--color-brand-primary);
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .time,
  .number {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-faint);
  }

  .time.failed {
    color: var(--color-feedback-error);
  }

  .head :global(.volume) {
    flex: none;
    width: 64px;
  }

  .stage {
    display: flex;
    flex: none;
    gap: var(--space-12);
    align-items: center;
    padding: var(--space-12);
  }

  ul {
    min-height: 0;
    margin: 0;
    padding: var(--space-8);
    overflow-y: auto;
    list-style: none;
    border-top: 1px solid var(--color-surface-line-strong);
  }

  @container (max-width: 460px) {
    .head :global(.volume) {
      display: none;
    }
  }
</style>
