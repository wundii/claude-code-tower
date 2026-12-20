<script lang="ts">
  // The dialog for a new session: start fresh, or take up an earlier session of the project.
  // Above it the account and the model a fresh session starts with, and its name.
  import type { Locale } from './bridge';
  import DialogFrame from './DialogFrame.svelte';
  import type { Translate } from './i18n';
  import { modelName } from './modelName';
  import { START_MODELS, type NewSessionState } from './newSession.svelte';
  import SelectMenu from './SelectMenu.svelte';

  let { dialog, t, locale }: { dialog: NewSessionState; t: Translate; locale: Locale } = $props();

  const dateTime = $derived(
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
  );

  let nameField = $state<HTMLInputElement>();

  /** The account the choice shows as picked: the user's, or else Claude Code's own. */
  const pickedAccount = $derived(
    dialog.account ?? dialog.accounts.find((account) => account.main)?.name ?? '',
  );

  // The keyboard starts in the name of a fresh session whenever the dialog opens: Enter
  // starts it, with the name or without one.
  $effect(() => {
    if (dialog.project) nameField?.focus();
  });
</script>

{#if dialog.project}
  <DialogFrame
    name="new-session"
    step="m"
    title={t('sessions.new.title', { name: dialog.project.name })}
    {t}
    onClose={() => dialog.close()}
  >
    <div class="content">
      <div class="picks">
        {#if dialog.accounts.length > 1}
          <div class="pick">
            <span>{t('accounts.pick')}</span>
            <SelectMenu
              label={t('accounts.pick')}
              options={dialog.accounts.map(({ name }) => ({ value: name, label: name }))}
              value={pickedAccount}
              onPick={(name) => void dialog.pickAccount(name)}
            />
          </div>
        {/if}
        <div class="pick">
          <span>{t('sessions.new.model.pick')}</span>
          <SelectMenu
            label={t('sessions.new.model.pick')}
            options={START_MODELS.map((model) => {
              const until = dialog.blockedUntil(model);
              return {
                value: model,
                label: modelName(model),
                disabled: until !== null,
                note:
                  until === null
                    ? undefined
                    : t('sessions.new.model.used_up', {
                        when: dateTime.format(new Date(until * 1000)),
                      }),
              };
            })}
            value={dialog.startModel}
            onPick={(model) => dialog.pickModel(model)}
          />
        </div>
      </div>

      <input
        class="name"
        type="text"
        aria-label={t('sessions.new.name.field')}
        placeholder={t('sessions.new.name.placeholder')}
        bind:this={nameField}
        bind:value={dialog.name}
        onkeydown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            dialog.startFresh();
          }
        }}
      />

      <button class="choice fresh" type="button" onclick={() => dialog.startFresh()}>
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
  </DialogFrame>
{/if}

<style>
  .content {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    min-height: 0;
    padding: var(--space-16) var(--space-16) var(--space-16) var(--space-20);
  }

  h3 {
    margin: var(--space-6) 0 0;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  button {
    color: inherit;
    background: none;
    border: none;
    cursor: pointer;
  }

  /* Account and model side by side, above "start fresh". */
  .picks {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-10) var(--space-24);
  }

  .pick {
    display: flex;
    align-items: center;
    gap: var(--space-10);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .choice {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
    padding: var(--space-12) var(--space-12);
    text-align: left;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .choice:hover:not(:disabled) {
    border-color: var(--color-brand-secondary);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-secondary) var(--tint-line), transparent);
  }

  .choice:disabled {
    cursor: not-allowed;
    opacity: var(--opacity-muted);
  }

  .fresh {
    border-color: var(--color-surface-line-strong);
  }

  .name {
    box-sizing: border-box;
    width: 100%;
    padding: var(--space-8) var(--space-12);
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  .name:focus {
    border-color: var(--color-brand-primary);
    outline: none;
  }

  .row {
    display: flex;
    align-items: baseline;
    gap: var(--space-10);
  }

  .title {
    min-width: 0;
    overflow: hidden;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .badge {
    flex: none;
    padding: 1px var(--space-8);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
  }

  time {
    flex: none;
    margin-left: auto;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .detail {
    display: -webkit-box;
    overflow: hidden;
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .note {
    margin: 0;
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
  }
</style>
