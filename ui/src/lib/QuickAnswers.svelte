<script lang="ts">
  // Fixed short answers for when it is the user's turn: one click, or Alt and the number of
  // the answer, sends it at once. What stands in the field to write in stays there.
  import type { TextKey } from './bridge';
  import type { Translate } from './i18n';

  let {
    t,
    onSend,
  }: {
    t: Translate;
    onSend: (answer: string) => void;
  } = $props();

  /** The answers, in the order of their numbers. */
  const ANSWERS: TextKey[] = [
    'console.quick.continue',
    'console.quick.stop',
    'console.quick.explain',
  ];

  let row = $state<HTMLDivElement>();

  /** Alt+1 is the first answer. Keys typed into a dialog or another part of the window are not meant. */
  function onKeydown(event: KeyboardEvent) {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    const answer = ANSWERS.find((_, index) => event.code === `Digit${index + 1}`);
    if (answer === undefined || !isMeant(event.target)) return;

    event.preventDefault();
    onSend(t(answer));
  }

  function isMeant(target: EventTarget | null): boolean {
    const around = row?.closest('.console');
    if (!around || !(target instanceof Node) || target === document.body) return true;

    return around.contains(target);
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="quick" role="group" aria-label={t('console.quick.title')} bind:this={row}>
  {#each ANSWERS as key, index (key)}
    {@const number = `${index + 1}`}
    <button
      type="button"
      title={t('console.quick.send', { answer: t(key), number })}
      onclick={() => onSend(t(key))}
    >
      {t(key)}
      <kbd aria-hidden="true">{t('console.quick.key', { number })}</kbd>
    </button>
  {/each}
</div>

<style>
  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0 0 10px;
  }

  button {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    height: 28px;
    padding: 0 6px 0 12px;
    font-size: 12.5px;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 999px;
    cursor: pointer;
    transition:
      color 150ms,
      border-color 150ms,
      background-color 150ms;
  }

  button:hover,
  button:focus-visible {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) 14%, transparent);
    border-color: var(--color-brand-secondary);
    outline: none;
  }

  kbd {
    padding: 1px 6px;
    font-family: inherit;
    font-size: 10.5px;
    color: var(--color-text-faint);
    background: var(--color-surface-panel);
    border-radius: 999px;
  }
</style>
