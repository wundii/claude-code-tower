<script lang="ts">
  // Something that is on or off.
  let { label, on, onToggle }: { label: string; on: boolean; onToggle: () => void } = $props();
</script>

<input type="checkbox" role="switch" aria-label={label} checked={on} onchange={onToggle} />

<style>
  /* The window would draw its own box in the light colours of the system. */
  input {
    position: relative;
    flex: none;
    width: 40px;
    height: 22px;
    margin: 0;
    appearance: none;
    cursor: pointer;
    background: var(--color-surface-line-strong);
    border-radius: var(--radius-full);
    transition: background var(--motion-fast) var(--ease);
  }

  input::after {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 16px;
    height: 16px;
    content: '';
    background: var(--color-text-muted);
    border-radius: var(--radius-full);
    transition: transform var(--motion-fast) var(--ease);
  }

  input:checked {
    background: var(--color-brand-secondary);
  }

  input:checked::after {
    background: var(--color-text-strong);
    transform: translateX(18px);
  }

  input:focus-visible {
    outline: 2px solid var(--color-brand-secondary-end);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    input,
    input::after {
      transition: none;
    }
  }
</style>
