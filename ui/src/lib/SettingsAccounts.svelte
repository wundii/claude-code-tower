<script lang="ts">
  // The accounts (spec 0009): which there are, add one (a name and a config folder of Claude
  // Code), remove one.
  import { accountErrorText } from './accountErrors';
  import type { AccountsState } from './accounts.svelte';
  import type { Translate } from './i18n';

  let { accounts, t }: { accounts: AccountsState; t: Translate } = $props();

  let name = $state('');

  async function add(event: SubmitEvent) {
    event.preventDefault();

    if (await accounts.addFromDialog(name)) name = '';
  }
</script>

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
    bind:value={name}
    placeholder={t('accounts.name')}
    aria-label={t('accounts.name')}
  />
  <button class="view-button" type="submit">{t('accounts.add')}</button>
</form>

<style>
  p {
    margin: 0;
    font-size: var(--font-size-md);
    line-height: 1.45;
  }

  .hint {
    max-width: 66ch;
    color: var(--color-text-muted);
  }

  .error {
    margin-bottom: var(--space-10);
    color: var(--color-feedback-error);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    margin: var(--space-12) 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    min-height: 44px;
    padding: var(--space-6) var(--space-8) var(--space-6) var(--space-12);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .name {
    flex: none;
    max-width: 40%;
    overflow: hidden;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .folder {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .remove {
    flex: none;
    width: 28px;
    height: 28px;
    font-size: var(--font-size-xl);
    line-height: 1;
    color: var(--color-text-muted);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: var(--radius-md);
  }

  .remove:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-line);
  }

  form {
    display: flex;
    gap: var(--space-8);
  }

  input {
    flex: 1;
    min-width: 0;
    min-height: 34px;
    padding: 0 var(--space-10);
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  input::placeholder {
    color: var(--color-text-faint);
  }
</style>
