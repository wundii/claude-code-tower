<script lang="ts" module>
  /** One entry of a menu. */
  export interface MenuItem {
    label: string;
    /** A sign before the label: the lines of an SVG of 14 by 14. */
    icon?: string;
    /** A new group begins here: a line parts it from what stands above. */
    separated?: boolean;
    /** What a screen reader says instead of the label, if the label alone is unclear. */
    ariaLabel?: string;
    /** The entry removes something. */
    danger?: boolean;
    disabled?: boolean;
    /** The entry is one of several choices: `true` marks the one that holds. */
    checked?: boolean;
    /** With `checked`: the entry is no choice among others but is switched on and off. */
    toggle?: boolean;
    run: () => void;
  }
</script>

<script lang="ts">
  // A button with three dots or three bars that opens a small menu below it. A click next to
  // the menu, Escape or a chosen entry close it. The three dots show no tip on hover: they
  // stand next to what they belong to, and a tip there would only get in the way.
  import MenuPanel from './MenuPanel.svelte';
  import MenuRow from './MenuItem.svelte';

  let {
    label,
    items,
    icon = 'dots',
    side = 'right',
  }: {
    label: string;
    items: MenuItem[];
    /** Three dots one above the other, or three bars. */
    icon?: 'dots' | 'bars';
    /** The edge of the button the menu is aligned with. */
    side?: 'left' | 'right';
  } = $props();

  let open = $state(false);
  /** The menu opens above its button: below, what it stands in would cut it off. */
  let upward = $state(false);
  let button = $state<HTMLButtonElement>();
  let menu = $state<HTMLDivElement>();

  // The keyboard starts on the first entry that can be chosen.
  $effect(() => {
    if (open) entries()[0]?.focus();
  });

  function entries(): HTMLButtonElement[] {
    return [...(menu?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
  }

  function roleOf({ checked, toggle }: MenuItem) {
    if (checked === undefined) return 'menuitem';

    return toggle ? 'menuitemcheckbox' : 'menuitemradio';
  }

  /** The heights the menu is built from (design patterns, "Baustein: Menü"). */
  const ROW = 32;
  const SEPARATOR = 13;
  const FRAME = 15;

  /** The box that cuts the menu off: the nearest one that scrolls or clips, else the window. */
  function room(): { top: number; bottom: number } {
    for (let box = button?.parentElement; box; box = box.parentElement) {
      const { overflowY } = getComputedStyle(box);
      if (overflowY !== 'visible' && overflowY !== '') return box.getBoundingClientRect();
    }

    return { top: 0, bottom: window.innerHeight };
  }

  function toggle() {
    if (!open && button) {
      const height =
        items.length * ROW + items.filter((item) => item.separated).length * SEPARATOR + FRAME;
      const box = button.getBoundingClientRect();
      const { top, bottom } = room();
      const below = Math.min(bottom, window.innerHeight) - box.bottom;
      const above = box.top - Math.max(top, 0);
      upward = height > below && above > below;
    }
    open = !open;
  }

  function close() {
    open = false;
    button?.focus();
  }

  function choose(item: MenuItem) {
    close();
    item.run();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }

    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

    event.preventDefault();
    const all = entries();
    const current = all.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    all[(current + step + all.length) % all.length]?.focus();
  }
</script>

<div class="anchor">
  <button
    class="more"
    class:open
    type="button"
    title={icon === 'bars' ? label : undefined}
    aria-label={label}
    aria-haspopup="menu"
    aria-expanded={open}
    data-opens={upward ? 'up' : undefined}
    bind:this={button}
    onclick={toggle}
  >
    {#if icon === 'bars'}
      <svg aria-hidden="true" width="16" height="12" viewBox="0 0 16 12" fill="currentColor">
        <rect width="16" height="2" rx="1" /><rect y="5" width="16" height="2" rx="1" /><rect
          y="10"
          width="16"
          height="2"
          rx="1"
        />
      </svg>
    {:else}
      <svg aria-hidden="true" width="4" height="16" viewBox="0 0 4 16" fill="currentColor">
        <circle cx="2" cy="2" r="1.6" /><circle cx="2" cy="8" r="1.6" /><circle
          cx="2"
          cy="14"
          r="1.6"
        />
      </svg>
    {/if}
  </button>

  {#if open}
    <!-- A press beside the menu is meant for the menu alone. What the menu stands in must not
         take it for its own: the title bar would start to move the window, and the click that
         closes the menu would never arrive. -->
    <div
      class="backdrop"
      role="presentation"
      onclick={close}
      onmousedown={(event) => event.stopPropagation()}
      ondblclick={(event) => event.stopPropagation()}
    ></div>
    <MenuPanel
      class={['menu', side, { upward }]}
      from={upward ? 'bottom' : 'top'}
      align={side === 'right' ? 'end' : 'start'}
      role="menu"
      aria-label={label}
      bind:element={menu}
      onkeydown={onKeydown}
    >
      {#each items as item (item.label)}
        {#if item.separated}<hr />{/if}
        {#snippet sign()}
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
            <path
              d={item.icon}
              fill="none"
              stroke="currentColor"
              stroke-width="1.3"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        {/snippet}
        <MenuRow
          icon={item.icon ? sign : undefined}
          checked={item.checked === true}
          danger={item.danger}
          role={roleOf(item)}
          aria-checked={item.checked}
          aria-label={item.ariaLabel}
          disabled={item.disabled}
          onclick={() => choose(item)}
        >
          {item.label}
        </MenuRow>
      {/each}
    </MenuPanel>
  {/if}
</div>

<style>
  .anchor {
    position: relative;
    flex: none;
  }

  .more {
    position: relative;
    z-index: 3;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    color: var(--color-text-normal);
    cursor: pointer;
    background: none;
    border: 0;
    border-radius: var(--radius-md);
  }

  .more:hover {
    background: var(--color-surface-hover);
  }

  /* Open: the button takes the ground of the menu and stands on the line the menu hangs from. */
  .more.open {
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border-radius: var(--radius-md) var(--radius-md) 0 0;
  }

  .more.open::after {
    position: absolute;
    right: 0;
    bottom: -2px;
    left: 0;
    height: 2px;
    content: '';
    background: var(--color-brand-primary);
  }

  .more.open[data-opens='up'] {
    border-radius: 0 0 var(--radius-md) var(--radius-md);
  }

  .more.open[data-opens='up']::after {
    top: -2px;
    bottom: auto;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 2;
  }

  .anchor :global(.menu) {
    position: absolute;
    /* Without a gap: the line of the button is the line of the menu. */
    top: 100%;
    z-index: 4;
    min-width: 190px;
  }

  .anchor :global(.menu.upward) {
    top: auto;
    bottom: 100%;
  }

  .anchor :global(.menu.right) {
    right: 0;
  }

  .anchor :global(.menu.left) {
    left: 0;
  }
</style>
