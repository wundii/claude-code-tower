<script lang="ts">
  // The images of a message as small pictures (spec 0005): a click shows one large. The room
  // for a picture is there before the picture is, so the conversation does not jump.
  import type { Translate } from './i18n';
  import { whenInSight } from './inSight';
  import type { MessageImagesState } from './messageImages.svelte';

  let {
    ids,
    pictures,
    size = 'lg',
    t,
    onLook,
  }: {
    ids: string[];
    pictures: MessageImagesState;
    /** `lg` in a message that was sent, `md` in one that waits. */
    size?: 'md' | 'lg';
    t: Translate;
    /** Shows the image at this place large. */
    onLook: (index: number) => void;
  } = $props();
</script>

<span class={['images', size]}>
  {#each ids as id, index (id)}
    {@const url = pictures.of(id)}
    {@const name = t('console.attachment.image', { number: `${index + 1}` })}
    <button
      type="button"
      title={name}
      aria-label={name}
      disabled={url === null}
      onclick={() => onLook(index)}
      use:whenInSight={() => void pictures.load(id)}
    >
      {#if url}<img src={url} alt="" draggable="false" />{/if}
    </button>
  {/each}
</span>

<style>
  .images {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
    white-space: normal;
  }

  button {
    display: block;
    width: 132px;
    height: 88px;
    padding: 0;
    overflow: hidden;
    cursor: zoom-in;
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    transition: border-color var(--motion-fast) var(--ease);
  }

  .md button {
    width: 60px;
    height: 40px;
  }

  button:hover:not(:disabled),
  button:focus-visible {
    border-color: var(--color-brand-primary);
  }

  button:disabled {
    cursor: default;
    opacity: var(--opacity-disabled);
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
