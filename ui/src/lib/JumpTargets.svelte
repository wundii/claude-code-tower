<script lang="ts">
  // The definitions of a name that has several, or the places it is used at, to pick one
  // (spec 0035, S3 and S6). Arrows and Enter
  // pick, Escape or a click beside it close the list.
  import type { CodePlace } from './bridge';
  import type { Translate } from './i18n';

  let {
    places,
    x,
    y,
    t,
    onChoose,
    onClose,
  }: {
    places: CodePlace[];
    x: number;
    y: number;
    t: Translate;
    onChoose: (place: CodePlace) => void;
    onClose: () => void;
  } = $props();

  let list = $state<HTMLDivElement>();
  let at = $state(0);

  $effect(() => list?.focus());

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') at = Math.min(places.length - 1, at + 1);
    else if (event.key === 'ArrowUp') at = Math.max(0, at - 1);
    else if (event.key === 'Enter') {
      const place = places[at];
      if (place) onChoose(place);
    } else if (event.key === 'Escape') onClose();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  function name(path: string): string {
    return path.split('/').pop() ?? path;
  }
</script>

<svelte:window
  onmousedown={(event) => {
    if (list && event.target instanceof Node && !list.contains(event.target)) onClose();
  }}
/>

<div
  class="targets"
  role="listbox"
  tabindex="-1"
  aria-label={t('code.jump.choose')}
  style:left="{x}px"
  style:top="{y + 12}px"
  bind:this={list}
  onkeydown={onKeydown}
>
  {#each places as place, index (`${place.path}:${place.line}:${place.column}`)}
    <button
      type="button"
      role="option"
      aria-selected={index === at}
      title={place.path}
      onmouseenter={() => (at = index)}
      onclick={() => onChoose(place)}
    >
      <span class="name">{name(place.path)}:{place.line + 1}</span>
      {#if place.lineText !== ''}
        <span class="text">{place.lineText}</span>
      {:else}
        <span class="text folder">
          {place.path.slice(0, place.path.length - name(place.path).length)}
        </span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .targets {
    position: fixed;
    z-index: var(--layer-toast);
    display: flex;
    flex-direction: column;
    max-width: min(560px, calc(100vw - 32px));
    max-height: 280px;
    padding: var(--space-4);
    overflow: auto;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
    outline: none;
  }

  button {
    display: flex;
    gap: var(--space-10);
    align-items: baseline;
    min-width: 0;
    padding: var(--space-6) var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    text-align: left;
    color: var(--color-text-normal);
    background: none;
    border: none;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  button[aria-selected='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-primary) var(--tint-soft), transparent);
  }

  .name {
    flex: none;
    font-family: var(--font-code);
  }

  .text {
    overflow: hidden;
    font-family: var(--font-code);
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .folder {
    font-family: inherit;
  }
</style>
