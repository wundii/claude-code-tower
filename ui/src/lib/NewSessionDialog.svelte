<script lang="ts">
  // The dialog for a new session: start fresh, or take up an earlier session of the project.
  import type { Locale } from './bridge';
  import type { Translate } from './i18n';
  import type { NewSessionState } from './newSession.svelte';

  let { dialog, t, locale }: { dialog: NewSessionState; t: Translate; locale: Locale } = $props();

  const dateTime = $derived(
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
  );

  let freshButton = $state<HTMLButtonElement>();

  /** The account the choice shows as picked: the user's, or else Claude Code's own. */
  const pickedAccount = $derived(
    dialog.account ?? dialog.accounts.find((account) => account.main)?.name ?? '',
  );

  // The keyboard starts on "start fresh" whenever the dialog opens.
  $effect(() => {
    if (dialog.project) freshButton?.focus();
  });

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && dialog.project) dialog.close();
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if dialog.project}
  <!-- A click on the dimmed window around the dialog closes it, like Escape. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    class="backdrop"
    onclick={(event) => {
      if (event.target === event.currentTarget) dialog.close();
    }}
  >
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="new-session-title">
      <div class="head">
        <h2 id="new-session-title">{t('sessions.new.title', { name: dialog.project.name })}</h2>
        <button
          class="close"
          type="button"
          title={t('sessions.new.close')}
          aria-label={t('sessions.new.close')}
          onclick={() => dialog.close()}
        >
          ×
        </button>
      </div>

      {#if dialog.accounts.length > 1}
        <label class="account">
          <span>{t('accounts.pick')}</span>
          <select
            value={pickedAccount}
            onchange={(event) => void dialog.pickAccount(event.currentTarget.value)}
          >
            {#each dialog.accounts as account (account.name)}
              <option value={account.name}>{account.name}</option>
            {/each}
          </select>
        </label>
      {/if}

      <button
        class="choice fresh"
        type="button"
        bind:this={freshButton}
        onclick={() => dialog.startFresh()}
      >
        <span class="title">{t('sessions.new.fresh.title')}</span>
        <span class="detail">{t('sessions.new.fresh.hint')}</span>
      </button>

      <h3>{t('sessions.new.resume.title')}</h3>

      {#if dialog.loading}
        <p class="note">{t('sessions.new.loading')}</p>
      {:else if dialog.sessions.length === 0}
        <p class="note">{t('sessions.new.resume.empty')}</p>
      {:else}
        <ul>
          {#each dialog.sessions as session (session.sessionId)}
            {@const lastActive = new Date(session.lastActiveSeconds * 1000)}
            <li>
              <button
                class="choice"
                type="button"
                disabled={session.runningOutside}
                onclick={() => dialog.resume(session)}
              >
                <span class="row">
                  <span class="title">{session.title}</span>
                  {#if session.runningOutside}
                    <span class="badge">{t('sessions.new.running_outside')}</span>
                  {/if}
                  <time datetime={lastActive.toISOString()}>{dateTime.format(lastActive)}</time>
                </span>
                {#if session.lastPrompt}
                  <span class="detail">{session.lastPrompt}</span>
                {/if}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 24px;
    background: rgb(0 0 0 / 55%);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(620px, 100%);
    /* Against the window, not the backdrop: in its grid a percentage does not hold and the
       dialog would grow with a long list of earlier sessions, out of sight below the window. */
    max-height: min(640px, 100dvh - 48px);
    padding: 18px;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-primary) 35%, transparent),
      0 24px 60px rgb(0 0 0 / 60%),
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
    overflow: hidden;
    font-size: 18px;
    font-style: italic;
    font-weight: 800;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  h3 {
    margin: 6px 0 0;
    font-size: 12px;
    font-weight: 500;
    color: var(--color-text-muted);
  }

  button {
    color: inherit;
    background: none;
    border: none;
    cursor: pointer;
  }

  .account {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    font-weight: 500;
    color: var(--color-text-muted);
  }

  select {
    min-width: 0;
    max-width: 280px;
    padding: 6px 8px;
    font: inherit;
    font-size: 13px;
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 7px;
  }

  .close {
    flex: none;
    width: 28px;
    height: 28px;
    font-size: 18px;
    line-height: 1;
    color: var(--color-text-muted);
    border-radius: 7px;
  }

  .close:hover {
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

  .choice {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
    padding: 11px 13px;
    text-align: left;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line);
    border-radius: 10px;
  }

  .choice:hover:not(:disabled) {
    border-color: var(--color-brand-secondary);
    box-shadow: 0 0 12px color-mix(in srgb, var(--color-brand-secondary) 45%, transparent);
  }

  .choice:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .fresh {
    border-color: var(--color-surface-line-strong);
  }

  .row {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  .title {
    min-width: 0;
    overflow: hidden;
    font-size: 14px;
    font-weight: 600;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .badge {
    flex: none;
    padding: 1px 7px;
    font-size: 11px;
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 999px;
  }

  time {
    flex: none;
    margin-left: auto;
    font-family: var(--font-code);
    font-size: 11px;
    color: var(--color-text-faint);
  }

  .detail {
    display: -webkit-box;
    overflow: hidden;
    font-size: 13px;
    color: var(--color-text-muted);
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .note {
    margin: 0;
    font-size: 13px;
    color: var(--color-text-muted);
  }
</style>
