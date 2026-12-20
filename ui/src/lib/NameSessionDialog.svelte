<script lang="ts">
  // After `/clear` the session goes on with a new conversation without a name: this asks for
  // one. Enter keeps it, Escape or "Später" leave the name to Claude.
  import { keepTabInside, returnFocus } from './dialogFocus';
  import type { Translate } from './i18n';
  import { veil } from './motion';

  let {
    t,
    onName,
    onSkip,
  }: {
    t: Translate;
    onName: (name: string) => void;
    onSkip: () => void;
  } = $props();

  let dialog = $state<HTMLDivElement>();
  let field = $state<HTMLInputElement>();
  let name = $state('');

  returnFocus();
  $effect(() => field?.focus());

  function keep() {
    const trimmed = name.trim();
    if (trimmed === '') onSkip();
    else onName(trimmed);
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') onSkip();
    else keepTabInside(event, dialog);
  }}
/>

<div
  class="backdrop dialog-behind"
  transition:veil={{ duration: 200 }}
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) onSkip();
  }}
>
  <div
    class="dialog dialog-line"
    role="dialog"
    aria-modal="true"
    aria-label={t('sessions.cleared.title')}
    bind:this={dialog}
  >
    <p>{t('sessions.cleared.title')}</p>
    <input
      bind:this={field}
      bind:value={name}
      aria-label={t('sessions.rename.field')}
      placeholder={t('sessions.new.name.placeholder')}
      onkeydown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          keep();
        }
      }}
    />
    <div class="answers">
      <button type="button" onclick={onSkip}>{t('sessions.cleared.skip')}</button>
      <button class="confirm" type="button" onclick={keep}>{t('sessions.cleared.keep')}</button>
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent);
  }

  .dialog {
    position: relative;
    width: min(440px, calc(100vw - 48px));
    padding: var(--space-20) var(--space-20) var(--space-16) var(--space-24);
    background: var(--color-surface-panel);
    box-shadow: 0 24px 80px
      color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent);
    animation: arrive 200ms ease-out backwards;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }

  p {
    margin: 0 0 var(--space-12);
    line-height: 1.5;
    color: var(--color-text-strong);
  }

  input {
    box-sizing: border-box;
    width: 100%;
    min-height: 36px;
    margin-bottom: var(--space-16);
    padding: 0 var(--space-10);
    font: inherit;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  input:focus {
    outline: none;
    border-color: var(--color-brand-primary);
  }

  .answers {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-8);
  }

  button {
    min-height: 36px;
    padding: 0 var(--space-16);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    cursor: pointer;
  }

  button:hover {
    border-color: var(--color-text-muted);
  }

  button.confirm {
    border-color: var(--color-brand-primary);
  }
</style>
