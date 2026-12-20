<script lang="ts" generics="Value extends string">
  // A choice of one out of two or three that stand side by side.
  let {
    label,
    options,
    value,
    onPick,
  }: {
    label: string;
    options: { value: Value; label: string }[];
    value: Value;
    onPick: (value: Value) => void;
  } = $props();

  let group = $state<HTMLDivElement>();

  function onKeydown(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (step === undefined) return;

    event.preventDefault();
    const at = options.findIndex((option) => option.value === value);
    const next = (at + step + options.length) % options.length;
    onPick(options[next]!.value);
    group?.querySelectorAll('button')[next]?.focus();
  }
</script>

<div class="segments" role="radiogroup" aria-label={label} bind:this={group}>
  {#each options as option (option.value)}
    <button
      type="button"
      role="radio"
      aria-checked={option.value === value}
      tabindex={option.value === value ? 0 : -1}
      onclick={() => onPick(option.value)}
      onkeydown={onKeydown}
    >
      {option.label}
    </button>
  {/each}
</div>

<style>
  .segments {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  button {
    padding: var(--space-6) var(--space-12);
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
    white-space: nowrap;
    cursor: pointer;
    background: none;
    border: 0;
  }

  button:hover {
    color: var(--color-text-strong);
  }

  button:focus-visible {
    outline: 2px solid var(--color-brand-secondary-end);
    outline-offset: -2px;
    border-radius: var(--radius-md);
  }

  button[aria-checked='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-line), transparent);
  }
</style>
