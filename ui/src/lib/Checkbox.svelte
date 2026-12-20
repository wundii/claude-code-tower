<script lang="ts">
  // The one checkbox of Tower. Drawn by Tower, not by the system: the system's empty box is
  // dark on the dark ground in some web views (WebKitGTK) and then cannot be told from no box
  // at all. `tone` is the colour when it is ticked: `success` for something done, like a file
  // that was seen.
  let {
    checked = $bindable(false),
    disabled = false,
    label,
    tone = 'info',
    onChange,
  }: {
    checked?: boolean;
    disabled?: boolean;
    /** Only when no visible text names the box. */
    label?: string;
    tone?: 'info' | 'success';
    onChange?: (checked: boolean) => void;
  } = $props();
</script>

<input
  type="checkbox"
  class="checkbox {tone}"
  bind:checked
  {disabled}
  aria-label={label}
  onchange={(event) => onChange?.(event.currentTarget.checked)}
/>

<style>
  .checkbox {
    display: grid;
    flex: none;
    place-content: center;
    width: 16px;
    height: 16px;
    margin: 0;
    appearance: none;
    background: var(--color-surface-ink);
    border: 1.5px solid var(--color-text-muted);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }

  .checkbox:hover:not(:disabled),
  :global(label:hover) > .checkbox:not(:disabled) {
    border-color: var(--color-text-strong);
  }

  .checkbox:focus-visible {
    outline: 2px solid var(--color-brand-primary);
    outline-offset: 2px;
  }

  .checkbox:disabled {
    cursor: default;
    opacity: var(--opacity-muted);
  }

  .info:checked {
    background: var(--color-feedback-info);
    border-color: var(--color-feedback-info);
  }

  .success:checked {
    background: var(--color-feedback-success);
    border-color: var(--color-feedback-success);
  }

  /* The tick: two sides of a small box, turned. */
  .checkbox:checked::after {
    width: 4px;
    height: 8px;
    margin-top: -2px;
    content: '';
    border: solid var(--color-surface-ink);
    border-width: 0 2px 2px 0;
    rotate: 45deg;
  }
</style>
