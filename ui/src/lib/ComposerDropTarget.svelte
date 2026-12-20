<script lang="ts">
  // Shows where files land while the user drags them over the window, and hands the mentions
  // of dropped files to `onInsert`. It lies over the nearest positioned element around it,
  // which is the console. The paths come from the window (through the bridge), not from the
  // browser's own drop: only the window knows where a file lies.
  import type { ComposerState } from './composer.svelte';
  import type { Translate } from './i18n';
  import { MOTION_FAST, motionDuration } from './motion';
  import { fade } from 'svelte/transition';

  let {
    composer,
    projectPath,
    t,
    onInsert,
  }: {
    composer: ComposerState;
    /** The folder of the session's project; files in it are mentioned relative to it. */
    projectPath: string;
    t: Translate;
    /** Puts the mentions into the message. */
    onInsert: (text: string) => void;
  } = $props();

  $effect(() => {
    const project = projectPath;
    const dropped = (paths: string[]) => {
      void composer.mention(project, paths).then(onInsert);
    };
    composer.onDropped = dropped;

    return () => {
      if (composer.onDropped === dropped) composer.onDropped = null;
    };
  });
</script>

{#if composer.dragging}
  <div class="drop" role="status" transition:fade={{ duration: motionDuration(MOTION_FAST) }}>
    <div class="frame">
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 28 28" fill="none">
        <path d="M14 4v13M8.5 11.5L14 17l5.5-5.5" stroke="currentColor" stroke-width="1.8" />
        <path d="M5 20v3h18v-3" stroke="currentColor" stroke-width="1.8" />
      </svg>
      <strong>{t('console.drop.title')}</strong>
      <span>{t('console.drop.hint')}</span>
    </div>
  </div>
{/if}

<style>
  .drop {
    position: absolute;
    inset: 0;
    z-index: 5;
    display: grid;
    padding: var(--space-16);
    pointer-events: none;
    background: color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent);
  }

  .frame {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    align-items: center;
    justify-content: center;
    color: var(--color-brand-secondary-end);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-hover), transparent);
    border: 2px dashed var(--color-brand-secondary-end);
    border-radius: var(--radius-lg);
  }

  strong {
    font-size: var(--font-size-xl);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  span {
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
  }
</style>
