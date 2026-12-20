<script lang="ts">
  // Language servers (spec 0035, E1 to E5): a switch for each, which loads its program the
  // first time, with progress, "Abbrechen", its version and "Entfernen". One that needs a
  // program the computer lacks says that it does not run and offers to install it (spec 0036,
  // R2, R6).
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
      {#snippet below()}
        <p class="program" role={loading ? 'status' : undefined}>
          {#if loading}
            <span>
              {servers.percent < 100
                ? t('code.loading', { percent: String(servers.percent) })
                : t('code.checking')}
            </span>
            <button class="link" type="button" onclick={() => void servers.cancel()}>
              {t('dialog.cancel')}
            </button>
          {:else if server.installed}
            <span>{t('code.installed', { version: server.version })}</span>
            <button
              class="link"
              type="button"
              aria-label={t('code.remove_label', { name: server.name })}
              onclick={() => void servers.remove(server.kind)}
            >
              {t('code.remove')}
            </button>
          {:else}
            <span>{t('code.not_installed', { size: String(server.megabytes) })}</span>
          {/if}
        </p>
        {#if loading}
          <progress max="100" value={servers.percent} aria-label={server.name}></progress>
        {/if}
        {#if server.missing}
          {@const program = server.missing}
          {@const installing = servers.installing === server.kind}
          {@const installFailed =
            servers.installFailed?.kind === server.kind ? servers.installFailed.error : null}
          <p class="missing">{t('code.missing.program', { program })}</p>
          {#if installing}
            <p class="program" role="status">
              <span>
                {servers.percent < 100
                  ? t('code.missing.loading', { program, percent: String(servers.percent) })
                  : t('code.missing.installing', { program })}
              </span>
              <button class="link" type="button" onclick={() => void servers.cancel()}>
                {t('dialog.cancel')}
              </button>
            </p>
            <progress
              max="100"
              value={servers.percent < 100 ? servers.percent : undefined}
              aria-label={program}
            ></progress>
          {:else}
            <p class="install">
              <button
                class="view-button"
                type="button"
                disabled={servers.loading !== null || servers.installing !== null}
                onclick={() => void servers.installMissing(server.kind)}
              >
                {t('code.missing.install', { program })}
              </button>
              <span>{t('code.missing.install_hint')}</span>
            </p>
          {/if}
          {#if installFailed}
            <p class="failed" role="alert">
              {installFailed.kind === 'failed'
                ? t('code.missing.failed', { program, reason: installFailed.reason })
                : problem(installFailed)}
            </p>
          {/if}
        {/if}
        {#if failed}
          <p class="failed" role="alert">{problem(failed)}</p>
        {/if}
        {#if server.enabled && server.problem !== null}
          <details class="failed">
            <summary>{t('code.not_running')}</summary>
            <pre>{server.problem}</pre>
          </details>
        {/if}
      {/snippet}
      <Switch
        label={t(TITLES[server.kind])}
        on={server.enabled || loading}
        onToggle={() => void servers.toggle(server.kind)}
      />
    </SettingRow>
  {/each}
{/if}

<style>
  .program {
    margin: var(--space-6) 0 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .missing {
    margin: var(--space-6) 0 0;
    font-size: var(--font-size-sm);
    color: var(--color-feedback-error);
  }

  .install {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    margin: var(--space-6) 0 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .link {
    padding: 0;
    margin-left: var(--space-8);
    font: inherit;
    color: var(--color-text-muted);
    text-decoration: underline;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .link:hover {
    color: var(--color-text-strong);
  }

  progress {
    display: block;
    width: 100%;
    height: 4px;
    margin-top: var(--space-6);
    overflow: hidden;
    appearance: none;
    background: var(--color-surface-raised);
    border: none;
    border-radius: var(--radius-xs);
  }

  progress::-webkit-progress-bar {
    background: var(--color-surface-raised);
  }

  progress::-webkit-progress-value {
    background: var(--color-brand-primary);
  }

  .failed {
    margin: var(--space-6) 0 0;
    font-size: var(--font-size-sm);
    color: var(--color-feedback-error);
  }

  pre {
    max-height: 160px;
    margin: var(--space-6) 0 0;
    overflow: auto;
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    white-space: pre-wrap;
  }
</style>
