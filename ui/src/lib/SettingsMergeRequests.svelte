<script lang="ts">
  // Where Tower is signed in at GitLab and GitHub (spec 0027, Z6): per instance as whom and
  // how, signing in anew and out. If Tower cannot sign in by itself, the user pastes a token
  // made on the page Tower opens (Z3).
  import type { ForgeKind, ForgeLogin, LoginWay } from './bridge';
  import { forgeErrorDetails, forgeErrorText } from './forgeErrors';
  import type { ForgeLoginsState } from './forgeLogins.svelte';
  import type { Translate } from './i18n';
  import SettingRow from './SettingRow.svelte';

  let {
    forges,
    query = '',
    t,
  }: {
    forges: ForgeLoginsState;
    query?: string;
    t: Translate;
  } = $props();

  let token = $state('');

  const KINDS = {
    gitLab: 'forges.kind.gitlab',
    gitHub: 'forges.kind.github',
  } as const satisfies Record<ForgeKind, string>;

  const WAYS = {
    ssh: 'forges.way.ssh',
    gh: 'forges.way.gh',
    manual: 'forges.way.manual',
  } as const satisfies Record<LoginWay, string>;

  function loginText(login: ForgeLogin): string {
    const signedIn = login.signedIn;
    if (!signedIn) return t('forges.signed_out');

    const who = signedIn.name ? `${signedIn.user} (${signedIn.name})` : signedIn.user;
    const how = `${t('forges.signed_in', { user: who })}, ${t(WAYS[signedIn.way])}`;
    return signedIn.kept ? how : `${how}. ${t('forges.not_kept')}`;
  }

  async function paste(event: SubmitEvent, host: string) {
    event.preventDefault();

    if (await forges.signInWithToken(host, token)) token = '';
  }
</script>

{#if query === ''}<p class="hint">{t('forges.hint')}</p>{/if}

{#if forges.searching && forges.list.length === 0}
  <p class="quiet" role="status">{t('forges.searching')}</p>
{:else if forges.list.length === 0}
  <p class="quiet">{t('forges.none')}</p>
{/if}

{#each forges.list as login (login.instance.host)}
  {@const host = login.instance.host}
  {@const busy = forges.busy === host}
  <SettingRow title={`${host} · ${t(KINDS[login.instance.kind])}`} hint={loginText(login)} {query}>
    <div class="actions">
      {#if login.signedIn}
        <button
          class="view-button"
          type="button"
          disabled={busy}
          onclick={() => void forges.signOut(host)}
        >
          {t('forges.sign_out')}
        </button>
      {/if}
      <button
        class="view-button"
        type="button"
        disabled={busy}
        onclick={() => void forges.signIn(host)}
      >
        {t(login.signedIn ? 'forges.sign_in_again' : 'forges.sign_in')}
      </button>
    </div>
  </SettingRow>

  {#if forges.asking === host}
    <div class="ask">
      <p>{t('forges.needs_token')}</p>
      <form onsubmit={(event) => void paste(event, host)}>
        <button class="view-button" type="button" onclick={() => void forges.openTokenPage(host)}>
          {t('forges.open_page')}
        </button>
        <input
          type="password"
          required
          autocomplete="off"
          spellcheck="false"
          bind:value={token}
          placeholder={t('forges.token')}
          aria-label={t('forges.token')}
        />
        <button class="view-button" type="submit" disabled={busy}>{t('forges.sign_in')}</button>
      </form>
    </div>
  {/if}

  {#if forges.error?.host === host}
    {@const details = forgeErrorDetails(forges.error.error)}
    <div class="error" role="alert">
      <p>{forgeErrorText(t, forges.error.error)}</p>
      {#if details}
        <details>
          <summary>{t('forges.details')}</summary>
          <pre>{details}</pre>
        </details>
      {/if}
    </div>
  {/if}
{/each}

<SettingRow title={t('mr.jira')} hint={t('mr.jira_hint')} {query} tall>
  <input
    type="url"
    class="jira"
    spellcheck="false"
    placeholder="https://"
    aria-label={t('mr.jira')}
    value={forges.jira}
    onchange={(event) => void forges.setJira(event.currentTarget.value)}
  />
</SettingRow>

<style>
  p {
    margin: 0;
    font-size: var(--font-size-md);
    line-height: 1.45;
  }

  .hint {
    max-width: 66ch;
    margin-bottom: var(--space-6);
    color: var(--color-text-muted);
  }

  .quiet {
    padding: var(--space-12) 0;
    color: var(--color-text-faint);
  }

  .actions {
    display: flex;
    gap: var(--space-8);
  }

  .ask {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    padding: var(--space-4) 0 var(--space-12);
    color: var(--color-text-muted);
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

  .jira {
    flex: none;
    width: 100%;
  }

  input::placeholder {
    color: var(--color-text-faint);
  }

  .error {
    padding: 0 0 var(--space-12);
    color: var(--color-feedback-error);
  }

  summary {
    margin-top: var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    cursor: pointer;
  }

  pre {
    max-height: 160px;
    margin: var(--space-6) 0 0;
    overflow: auto;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    white-space: pre-wrap;
  }
</style>
