<script lang="ts">
  // The star in the margin left of an answer: it keeps the answer as a favorite and shows that
  // it is kept (spec 0023). Quiet until the pointer or the focus is on the answer.
  import type { Translate } from './i18n';

  let { kept, t, onToggle }: { kept: boolean; t: Translate; onToggle: () => void } = $props();

  const label = $derived(kept ? t('favorites.kept') : t('favorites.keep'));
</script>

<button
  type="button"
  class:kept
  aria-label={t('favorites.keep')}
  aria-pressed={kept}
  title={label}
  onclick={onToggle}
>
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
    <path
      d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.8L7 10.2 3.5 12l.7-3.8L1.4 5.5l3.9-.6L7 1.4z"
      fill={kept ? 'currentColor' : 'none'}
      stroke="currentColor"
      stroke-width="1.2"
      stroke-linejoin="round"
    />
  </svg>
</button>

<style>
  button {
    position: absolute;
    top: 0;
    left: -25px;
    display: grid;
    place-items: center;
    width: 25px;
    height: 24px;
    padding: 0;
    color: var(--color-text-faint);
    background: none;
    border: 0;
    cursor: pointer;
    opacity: 0;
    transition:
      opacity var(--motion-fast) var(--ease),
      color var(--motion-fast) var(--ease);
  }

  :global(.entry.assistant:hover) > button,
  button:focus-visible,
  button.kept {
    opacity: 1;
  }

  button:hover,
  button.kept {
    color: var(--color-brand-highlight);
  }
</style>
