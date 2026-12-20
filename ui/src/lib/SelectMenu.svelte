<script lang="ts">
  // A choice of one out of a few, in the style of Tower. The select of the browser would open
  // a list that the system draws in its own light colours. A click next to the list, Escape,
  // Tab or a choice close it.
  import { MOTION_MEDIUM, pop } from './motion';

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
    <div
      class="list {opens}"
      role="listbox"
      tabindex="-1"
      aria-label={label}
      bind:this={list}
      onkeydown={onListKeydown}
      transition:pop={{ duration: MOTION_MEDIUM }}
    >
      {#each options as option (option.value)}
        <button
          type="button"
          role="option"
          aria-selected={option.value === value}
          disabled={option.disabled}
          onclick={() => pick(option.value)}
        >
          <span class="label">{option.label}</span>
          {#if option.note}
            <span class="note">{option.note}</span>
          {/if}
          {#if option.value === value}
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
    max-width: 280px;
  }

  button {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 32px;
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
    background: none;
    border: 0;
    border-radius: var(--radius-md);
  }

  .value {
    min-width: 130px;
    padding: 0 var(--space-12);
    font-weight: var(--font-weight-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .value:hover,
  .value.open {
    border-color: var(--color-brand-secondary);
  }

  .value span {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .value svg {
    flex: none;
    color: var(--color-text-muted);
  }

  button:disabled {
    color: var(--color-text-faint);
    cursor: not-allowed;
  }

  .label {
    flex: 1;
  }

  .note {
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-muted);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 2;
  }

  .list {
    position: absolute;
    right: 0;
    z-index: 4;
    min-width: 100%;
    max-height: 220px;
    padding: var(--space-6);
    overflow-y: auto;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    outline: none;
    box-shadow:
      var(--ring) color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent),
      var(--shadow-menu),
      var(--glow-lg)
        color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
  }

  .list.down {
    top: calc(100% + 4px);
    transform-origin: top right;
  }

  .list.up {
    bottom: calc(100% + 4px);
    transform-origin: bottom right;
  }

  .list button {
    padding: 0 var(--space-10);
  }

  .list button:hover:not(:disabled),
  .list button:focus-visible {
    background: var(--color-surface-hover);
  }

  .check {
    flex: none;
    color: var(--color-brand-primary);
  }
</style>
