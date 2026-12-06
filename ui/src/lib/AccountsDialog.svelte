<script lang="ts">
  // The dialog with the accounts: which there are, add one (a name and a config folder of
  // Claude Code), remove one.
  import { accountErrorText } from './accountErrors';
  import type { AccountsState } from './accounts.svelte';
  import type { Translate } from './i18n';

  let { accounts, t }: { accounts: AccountsState; t: Translate } = $props();

  let name = $state('');
  let nameInput = $state<HTMLInputElement>();

  // The keyboard starts in the name of a new account.
  $effect(() => nameInput?.focus());

  async function add(event: SubmitEvent) {
    event.preventDefault();

    if (await accounts.addFromDialog(name)) name = '';
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') accounts.close();
  }}
/>

<!-- A click on the dimmed window around the dialog closes it, like Escape. -->
<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) accounts.close();
  }}
>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="accounts-title">
    <div class="head">
      <h2 id="accounts-title">{t('accounts.title')}</h2>
      <button
        class="close"
        type="button"
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={() => accounts.close()}
      >
        ×
      </button>
    </div>
    <p class="hint">{t('accounts.hint')}</p>

    <ul>
      {#each accounts.list as account (account.name)}
        <li>
          <span class="name">{account.name}</span>
          <span class="folder" title={account.folder}>{account.folder}</span>
          {#if !account.main}
            <button
              class="remove"
              type="button"
              title={t('accounts.remove', { name: account.name })}
              aria-label={t('accounts.remove', { name: account.name })}
              onclick={() => void accounts.remove(account.name)}
            >
              ×
            </button>
          {/if}
        </li>
      {/each}
    </ul>

    {#if accounts.error}
      <p class="error" role="alert">{accountErrorText(t, accounts.error)}</p>
    {/if}

    <form onsubmit={add}>
      <input
        type="text"
        required
        bind:this={nameInput}
        bind:value={name}
        placeholder={t('accounts.name')}
        aria-label={t('accounts.name')}
      />
      <button class="add" type="submit">{t('accounts.add')}</button>
    </form>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 24px;
    background: color-mix(in srgb, var(--color-surface-ink) 70%, transparent);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(560px, 100%);
    max-height: min(640px, 100%);
    padding: 18px;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-primary) 35%, transparent),
      0 24px 60px color-mix(in srgb, var(--color-surface-ink) 60%, transparent),
      0 0 30px color-mix(in srgb, var(--color-brand-primary) 25%, transparent);
    animation: arrive 240ms ease-out both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  h2 {
    margin: 0;
    font-size: 18px;
    font-style: italic;
    font-weight: 800;
    color: var(--color-text-strong);
  }

  .hint {
    margin: 0;
    font-size: 13px;
    line-height: 1.45;
    color: var(--color-text-muted);
  }

  button {
    color: inherit;
    background: none;
    border: none;
    cursor: pointer;
  }

  .close,
  .remove {
    flex: none;
    width: 28px;
    height: 28px;
    font-size: 18px;
    line-height: 1;
    color: var(--color-text-muted);
    border-radius: 7px;
  }

  .close:hover,
  .remove:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 6px 8px 6px 13px;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line);
    border-radius: 10px;
  }

  .name {
    flex: none;
    max-width: 40%;
    overflow: hidden;
    font-size: 14px;
    font-weight: 600;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .folder {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: 11px;
    color: var(--color-text-faint);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .error {
    margin: 0;
    font-size: 13px;
    color: var(--color-feedback-error);
  }

  form {
    display: flex;
    gap: 8px;
  }

  input {
    flex: 1;
    min-width: 0;
    min-height: 36px;
    padding: 0 10px;
    font: inherit;
    font-size: 13px;
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
  }

  input::placeholder {
    color: var(--color-text-faint);
  }

  .add {
    flex: none;
    min-height: 36px;
    padding: 0 16px;
    font-weight: 600;
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
  }

  .add:hover {
    border-color: var(--color-brand-secondary);
  }

  @media (prefers-reduced-motion: reduce) {
    .dialog {
      animation: none;
    }
  }
</style>
