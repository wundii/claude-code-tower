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
  import { MOTION_MEDIUM, pop } from './motion';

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
    bind:this={button}
    onclick={() => (open = !open)}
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
    <!-- svelte-ignore a11y_interactive_supports_focus -->
    <div
      class="menu {side}"
      role="menu"
      aria-label={label}
      bind:this={menu}
      onkeydown={onKeydown}
      transition:pop={{ duration: MOTION_MEDIUM }}
    >
      {#each items as item (item.label)}
        {#if item.separated}<div class="line" role="separator"></div>{/if}
        <button
          class:danger={item.danger}
          type="button"
          role={roleOf(item)}
          aria-checked={item.checked}
          aria-label={item.ariaLabel}
          disabled={item.disabled}
          onclick={() => choose(item)}
        >
          <span class="label">
            {#if item.icon}
              <svg class="icon" aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
                <path
                  d={item.icon}
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.3"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            {/if}
            {item.label}
          </span>
          {#if item.checked}
            <svg class="check" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
              <path
                d="M2 6.5l2.8 2.8L10 3.5"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
              />
            </svg>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .anchor {
    position: relative;
    flex: none;
  }

  button {
    color: var(--color-text-normal);
    background: none;
    border: 0;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .more {
    position: relative;
    z-index: 3;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
  }

  .more:hover {
    background: var(--color-surface-hover);
  }

  .more.open {
    background: color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 2;
  }

  .menu {
    position: absolute;
    top: 30px;
    z-index: 4;
    display: flex;
    flex-direction: column;
    min-width: 190px;
    padding: var(--space-6);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    box-shadow:
      var(--ring) color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent),
      var(--shadow-menu),
      var(--glow-lg)
        color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
  }

  .menu.right {
    right: 0;
    transform-origin: top right;
  }

  .menu.left {
    left: 0;
    transform-origin: top left;
  }

  .menu button {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    justify-content: space-between;
    min-height: 32px;
    padding: 0 var(--space-10);
    text-align: left;
    white-space: nowrap;
    color: var(--color-text-strong);
  }

  .menu button:hover:not(:disabled) {
    background: var(--color-surface-hover);
  }

  .line {
    height: 1px;
    margin: var(--space-6) var(--space-4);
    background: var(--color-surface-line-strong);
  }

  .label {
    display: flex;
    gap: var(--space-10);
    align-items: center;
  }

  .icon {
    flex: none;
    color: var(--color-text-muted);
  }

  .menu button:hover:not(:disabled) .icon {
    color: var(--color-brand-secondary-end);
  }

  .check {
    flex: none;
    color: var(--color-brand-primary);
  }

  .menu button.danger {
    color: var(--color-feedback-error);
  }

  .menu button:disabled {
    cursor: not-allowed;
    opacity: var(--opacity-disabled);
  }
</style>
