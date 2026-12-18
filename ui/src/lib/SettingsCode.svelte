<script lang="ts">
  // Language servers (spec 0035, E1 to E5): a switch for each, which loads its program the
  // first time, with progress, "Abbrechen", its version and "Entfernen".
  import type { InstallError, LanguageServerKind, TextKey } from './bridge';
  import type { Translate } from './i18n';
  import type { LanguageServersState } from './languageServers.svelte';
  import SettingRow from './SettingRow.svelte';
  import type { SettingId } from './settingsIndex';
  import Switch from './Switch.svelte';

  let {
    servers,
    shows = () => true,
    query = '',
    t,
  }: {
    servers: LanguageServersState;
    shows?: (id: SettingId) => boolean;
    query?: string;
    t: Translate;
  } = $props();

  const TITLES: Record<LanguageServerKind, TextKey> = {
    php: 'code.php.title',
    rust: 'code.rust.title',
  };
  const HINTS: Record<LanguageServerKind, TextKey> = {
    php: 'code.php.hint',
    rust: 'code.rust.hint',
  };

  function problem(error: InstallError): string {
    switch (error.kind) {
      case 'damaged':
        return t('code.failed.damaged');
      case 'noLoader':
        return t('code.failed.no_loader');
      case 'busy':
        return t('code.failed.busy');
      case 'failed':
        return t('code.failed.other', { reason: error.reason });
      default:
        return '';
    }
  }
</script>

{#if shows('languageServers')}
  {#each servers.list as server (server.kind)}
    {@const loading = servers.loading === server.kind}
    {@const failed = servers.failed?.kind === server.kind ? servers.failed.error : null}
    <SettingRow title={t(TITLES[server.kind])} hint={t(HINTS[server.kind])} {query}>
      <Switch
        label={t(TITLES[server.kind])}
        on={server.enabled || loading}
        onToggle={() => void servers.toggle(server.kind)}
      />
    </SettingRow>
    <div class="program">
      <span class="state" role={loading ? 'status' : undefined}>
        {#if loading}
          {servers.percent < 100
            ? t('code.loading', { name: server.name, percent: String(servers.percent) })
            : t('code.checking', { name: server.name })}
        {:else if server.installed}
          {t('code.installed', { name: server.name, version: server.version })}
        {:else}
          {t('code.not_installed', {
            name: server.name,
            version: server.version,
            size: String(server.megabytes),
          })}
        {/if}
      </span>
      {#if loading}
        <button class="view-button" type="button" onclick={() => void servers.cancel()}>
          {t('dialog.cancel')}
        </button>
      {:else if server.installed}
        <button
          class="view-button"
          type="button"
          aria-label={t('code.remove_label', { name: server.name })}
          onclick={() => void servers.remove(server.kind)}
        >
          {t('code.remove')}
        </button>
      {/if}
    </div>
    {#if server.missing}
      <p class="missing">{t('code.missing.program', { program: server.missing })}</p>
    {/if}
    {#if loading}
      <progress max="100" value={servers.percent} aria-label={server.name}></progress>
    {/if}
    {#if failed}
      <p class="failed" role="alert">{problem(failed)}</p>
    {/if}
    {#if server.enabled && server.problem !== null}
      <details class="failed">
        <summary>{t('code.not_running', { name: server.name })}</summary>
        <pre>{server.problem}</pre>
      </details>
    {/if}
  {/each}
{/if}

<style>
  .program {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    margin: -4px 0 8px;
    font-size: 12px;
    color: var(--color-text-muted);
  }

  progress {
    width: 100%;
    height: 6px;
    overflow: hidden;
    appearance: none;
    background: var(--color-surface-raised);
    border: none;
    border-radius: 3px;
  }

  progress::-webkit-progress-bar {
    background: var(--color-surface-raised);
  }

  progress::-webkit-progress-value {
    background: var(--color-brand-primary);
  }

  .missing {
    margin: -4px 0 8px;
    font-size: 12px;
    color: var(--color-text-muted);
  }

  .failed {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--color-feedback-error);
  }

  pre {
    max-height: 160px;
    margin: 6px 0 0;
    overflow: auto;
    font-size: 11px;
    color: var(--color-text-muted);
    white-space: pre-wrap;
  }
</style>
