<script lang="ts">
  // A choice of one out of a few, in the style of Tower. The select of the browser would open
  // a list that the system draws in its own light colours. A click next to the list, Escape,
  // Tab or a choice close it.
  import MenuItem from './MenuItem.svelte';
  import MenuPanel from './MenuPanel.svelte';

  let {
    label,
    options,
    value,
    onPick,
    opens = 'down',
  }: {
    /** What is chosen here, for a screen reader. */
    label: string;
    /** `disabled` cannot be picked; `note` says why, beside the label. */
    options: { value: string; label: string; disabled?: boolean; note?: string }[];
    value: string;
    onPick: (value: string) => void;
    /** Where the list opens. Up where there is no room below, e.g. at the end of a dialog. */
    opens?: 'down' | 'up';
  } = $props();

  let open = $state(false);
  let button = $state<HTMLButtonElement>();
  let list = $state<HTMLDivElement>();

  const chosen = $derived(options.find((option) => option.value === value)?.label ?? '');

  function entries(): HTMLButtonElement[] {
    return [...(list?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
  }

  // The keyboard starts on what is chosen now.
  $effect(() => {
    if (!open) return;

    const all = entries();
    (all.find((entry) => entry.getAttribute('aria-selected') === 'true') ?? all[0])?.focus();
  });

  function close() {
    open = false;
    button?.focus();
  }

  function pick(picked: string) {
    close();
    if (picked !== value) onPick(picked);
  }

  function onButtonKeydown(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

    event.preventDefault();
    open = true;
  }

  function onListKeydown(event: KeyboardEvent) {
    const all = entries();
    const current = all.indexOf(document.activeElement as HTMLButtonElement);

    switch (event.key) {
      case 'Escape':
        // Meant for the list, not for the dialog it stands in.
        event.stopPropagation();
        close();
        break;
      case 'Tab':
        close();
        break;
      case 'ArrowDown':
        event.preventDefault();
        all[Math.min(current + 1, all.length - 1)]?.focus();
        break;
      case 'ArrowUp':
        event.preventDefault();
        all[Math.max(current - 1, 0)]?.focus();
        break;
      case 'Home':
        event.preventDefault();
        all[0]?.focus();
        break;
      case 'End':
        event.preventDefault();
        all.at(-1)?.focus();
        break;
    }
  }
</script>

<div class="anchor">
  <button
    class="value"
    class:open
    class:up={opens === 'up'}
    type="button"
    aria-label={`${label}: ${chosen}`}
    aria-haspopup="listbox"
    aria-expanded={open}
    bind:this={button}
    onclick={() => (open = !open)}
    onkeydown={onButtonKeydown}
  >
    <span>{chosen}</span>
    <svg aria-hidden="true" width="10" height="6" viewBox="0 0 10 6">
      <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
    </svg>
  </button>

  {#if open}
    <div class="backdrop" role="presentation" onclick={close}></div>
    <MenuPanel
      class="list {opens}"
      align="end"
      from={opens === 'up' ? 'bottom' : 'top'}
      role="listbox"
      tabindex={-1}
      aria-label={label}
      bind:element={list}
      onkeydown={onListKeydown}
    >
      {#each options as option (option.value)}
        {#snippet why()}{option.note}{/snippet}
        <MenuItem
          role="option"
          aria-selected={option.value === value}
          checked={option.value === value}
          note={option.note ? why : undefined}
          disabled={option.disabled}
          onclick={() => pick(option.value)}
        >
          {option.label}
        </MenuItem>
      {/each}
    </MenuPanel>
  {/if}
</div>

<style>
  .anchor {
    position: relative;
    flex: none;
    max-width: 280px;
  }

  .value {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-width: 130px;
    min-height: 32px;
    padding: 0 var(--space-12);
    font: inherit;
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .value:hover {
    border-color: var(--color-brand-secondary);
  }

  /* Open: the field takes the ground of the list and stands on the line the list hangs from. */
  .value.open {
    background: var(--color-surface-raised);
    border-color: var(--color-surface-line-strong);
    border-bottom-color: var(--color-brand-primary);
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  }

  .value.open.up {
    border-top-color: var(--color-brand-primary);
    border-bottom-color: var(--color-surface-line-strong);
    border-radius: 0 0 var(--radius-lg) var(--radius-lg);
  }

  .value span {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .value svg {
    flex: none;
    color: var(--color-text-muted);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 2;
  }

  .anchor :global(.list) {
    position: absolute;
    right: 0;
    z-index: 4;
    min-width: 100%;
    max-height: 220px;
    outline: none;
  }

  .anchor :global(.list.down) {
    top: calc(100% - 1px);
  }

  .anchor :global(.list.up) {
    bottom: calc(100% - 1px);
  }
</style>
