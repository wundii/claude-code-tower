<script lang="ts">
  // The button that fetches all remotes, when that was done last, and what is under way
  // instead (spec 0021, H1 to H4, K2).
  import type { Locale } from './bridge';
  import type { GitLogState } from './gitLog.svelte';
  import type { GitRemoteState, RemoteAction } from './gitRemote.svelte';
  import type { Translate } from './i18n';
  import { ago } from './inputHistory';

  let {
    log,
    remote,
    locale,
    t,
  }: { log: GitLogState; remote: GitRemoteState; locale: Locale; t: Translate } = $props();

  const path = $derived(log.project?.path ?? '');
  const running = $derived(remote.running[path]);
  const fetched = $derived(log.refs?.fetchedSeconds ?? null);

  function runningText(action: RemoteAction): string {
    if (action.kind === 'fetch') return t('git_log.remote.fetching');

    const { branch } = action;
    if (action.kind === 'checkout') return t('git_log.remote.checking_out', { branch });
    return action.kind === 'pull'
      ? t('git_log.remote.pulling', { branch })
      : t('git_log.remote.pushing', { branch });
  }
</script>

<div class="remote" role="status">
  {#if running}
    <span class="turning" aria-hidden="true"></span>
    <span>{runningText(running)}</span>
    <!-- A checkout writes the files in one go: it cannot be stopped half way. -->
    {#if running.kind !== 'checkout'}
      <button type="button" class="view-button" onclick={() => void remote.cancel(path)}>
        {t('dialog.cancel')}
      </button>
    {/if}
  {:else if fetched !== null}
    <span class="when">
      {t('git_log.remote.fetched_at', { when: ago(fetched, Date.now() / 1000, locale) })}
    </span>
  {/if}
</div>
<button
  type="button"
  class="view-button"
  disabled={running !== undefined || (log.refs?.remotes ?? []).length === 0}
  onclick={() => void remote.fetch(path)}
>
  {t('git_log.remote.fetch')}
</button>

<style>
  .remote {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    margin-left: auto;
    font-size: var(--font-size-sm);
    white-space: nowrap;
  }

  .when {
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .turning {
    width: 12px;
    height: 12px;
    border: 2px solid var(--color-surface-line-strong);
    border-top-color: var(--color-brand-primary);
    border-radius: var(--radius-full);
    animation: turn var(--motion-pulse) linear infinite;
  }

  @keyframes turn {
    to {
      transform: rotate(1turn);
    }
  }
</style>
