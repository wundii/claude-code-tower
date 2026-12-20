<script lang="ts">
  // The definitions of a name that has several, or the places it is used at, to pick one
  // (spec 0035, S3 and S6). Arrows and Enter
  // pick, Escape or a click beside it close the list.
  import type { CodePlace } from './bridge';
  import type { Translate } from './i18n';
  import MenuItem from './MenuItem.svelte';
  import MenuPanel from './MenuPanel.svelte';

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

<MenuPanel
  class="jump-targets"
  role="listbox"
  tabindex={-1}
  aria-label={t('code.jump.choose')}
  style="left: {x}px; top: {y + 12}px"
  bind:element={list}
  onkeydown={onKeydown}
>
  {#each places as place, index (`${place.path}:${place.line}:${place.column}`)}
    <MenuItem
      role="option"
      aria-selected={index === at}
      active={index === at}
      title={place.path}
      onmouseenter={() => (at = index)}
      onclick={() => onChoose(place)}
    >
      <span class="code">{name(place.path)}:{place.line + 1}</span>
      {#snippet note()}
        {#if place.lineText !== ''}
          <span class="code">{place.lineText}</span>
        {:else}
          {place.path.slice(0, place.path.length - name(place.path).length)}
        {/if}
      {/snippet}
    </MenuItem>
  {/each}
</MenuPanel>

<style>
  /* At the name in the code. The panel is the first thing this component draws, so there is
     no element of its own to hang the rule on. */
  :global(.jump-targets) {
    position: fixed;
    z-index: var(--layer-toast);
    max-width: min(560px, calc(100vw - 32px));
    max-height: 280px;
    outline: none;
  }

  .code {
    font-family: var(--font-code);
  }
</style>
