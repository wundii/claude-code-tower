<script lang="ts">
  // Language servers (spec 0035, E1 to E5; spec 0036, R2 and R6): for each a lamp and a
  // sentence that say in what state it is, and beside them the one thing to do now. The switch
  // is there only when it has something to switch: until then "Installieren" gets all it lacks.
  import Button from './Button.svelte';
  import type { InstallError, LanguageServerKind, LanguageServerState, TextKey } from './bridge';
  import type { Translate } from './i18n';
  import type { LanguageServersState, ServerStage } from './languageServers.svelte';
  import PopupMenu, { type MenuItem } from './PopupMenu.svelte';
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
  /** The buttons that lead on from a state. */
  const ACTIONS: Partial<Record<ServerStage, TextKey>> = {
    none: 'code.setup',
    missing: 'code.finish',
    failed: 'code.retry',
    notRunning: 'code.restart',
  };

  function sentence(server: LanguageServerState, stage: ServerStage): string {
    const program = server.missing ?? '';
    switch (stage) {
      case 'none':
        return t('code.none');
      case 'missing':
        return t('code.missing.program', { program });
      case 'failed':
        return t('code.setup_failed');
      case 'notRunning':
        return t('code.not_running', { name: server.name });
      case 'ready':
        return t('code.ready');
      case 'off':
        return t('code.off');
      case 'settingUp':
        if (servers.setup?.part === 'program') {
          return t(servers.percent < 100 ? 'code.missing.loading' : 'code.missing.installing', {
            program,
          });
        }
        return t(servers.percent < 100 ? 'code.loading' : 'code.checking', { name: server.name });
    }
  }

  /** What more there is to say, in small print below the sentence. */
  function note(server: LanguageServerState, stage: ServerStage): string | null {
    const { name, missing: program } = server;
    const size = String(server.megabytes);
    switch (stage) {
      case 'none':
        return program == null
          ? t('code.size', { size })
          : t('code.size_with_program', { name, program });
      case 'missing':
        return t('code.missing.size');
      case 'notRunning':
        return t('code.not_running_hint');
      case 'settingUp': {
        const { step, steps } = servers.setup!;
        return steps > 1
          ? t('code.step', { step: String(step), steps: String(steps) })
          : t('code.goes_on');
      }
      default:
        return null;
    }
  }

  /** Why it did not work, unless a program said so itself: its words stand in a message. */
  function reason(error: InstallError): string | null {
    switch (error.kind) {
      case 'damaged':
        return t('code.failed.damaged');
      case 'noLoader':
        return t('code.failed.no_loader');
      case 'busy':
        return t('code.failed.busy');
      default:
        return null;
    }
  }

  function act(kind: LanguageServerKind, stage: ServerStage) {
    void (stage === 'notRunning' ? servers.restart(kind) : servers.setUp(kind));
  }

  function menuOf(server: LanguageServerState): MenuItem[] {
    return [
      { label: t('code.installed', { version: server.version }), disabled: true, run: () => {} },
      {
        label: t('code.remove_label', { name: server.name }),
        separated: true,
        danger: true,
        disabled: servers.setup !== null,
        run: () => void servers.remove(server.kind),
      },
    ];
  }
</script>

{#snippet message(text: string)}
  <details>
    <summary>{t('code.show_message')}</summary>
    <pre>{text}</pre>
  </details>
{/snippet}

{#if shows('languageServers')}
  {#each servers.list as server (server.kind)}
    {@const title = t(TITLES[server.kind])}
    {@const stage = servers.stageOf(server)}
    {@const more = note(server, stage)}
    {@const error = servers.failed?.kind === server.kind ? servers.failed.error : null}
    {@const action = ACTIONS[stage]}
    <SettingRow {title} hint={t(HINTS[server.kind])} {query}>
      {#snippet below()}
        <div class="state" class:wide={stage === 'settingUp'}>
          <p class="sentence {stage}" role={stage === 'settingUp' ? 'status' : undefined}>
            <i class="lamp"></i>{sentence(server, stage)}
          </p>
          <div class="more">
            {#if stage === 'settingUp'}
              <progress
                max="100"
                value={servers.percent < 100 ? servers.percent : undefined}
                aria-label={title}
              ></progress>
            {/if}
            {#if more}<p>{more}</p>{/if}
            {#if error}
              {@const why = reason(error)}
              {#if why}<p role="alert">{why}</p>{/if}
              {#if error.kind === 'failed'}{@render message(error.reason)}{/if}
            {/if}
            {#if stage === 'notRunning' && server.problem}{@render message(server.problem)}{/if}
          </div>
        </div>
      {/snippet}
      {#if server.installed && stage !== 'settingUp'}
        <PopupMenu label={t('code.menu', { name: server.name })} items={menuOf(server)} />
      {/if}
      {#if stage === 'settingUp'}
        <Button onclick={() => void servers.cancel()}>{t('dialog.cancel')}</Button>
      {:else if action}
        <Button
          aria-label="{t(action, { program: server.missing ?? '' })}: {title}"
          disabled={servers.setup !== null}
          onclick={() => act(server.kind, stage)}
        >
          {t(action, { program: server.missing ?? '' })}
        </Button>
      {:else}
        <Switch
          label={title}
          on={server.enabled}
          onToggle={() => void servers.toggle(server.kind)}
        />
      {/if}
    </SettingRow>
  {/each}
{/if}

<style>
  .state {
    margin-top: var(--space-8);
    font-size: var(--font-size-sm);
  }

  /* The bar keeps its length while the sentence above it changes. */
  .wide {
    width: 420px;
    max-width: 100%;
  }

  .state p {
    margin: 0;
  }

  .sentence {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .lamp {
    flex: none;
    width: 8px;
    height: 8px;
    background: currentcolor;
    border-radius: var(--radius-full);
  }

  .ready,
  .missing,
  .settingUp,
  .failed,
  .notRunning {
    .lamp {
      box-shadow: var(--glow-sm) currentcolor;
    }
  }

  .ready {
    color: var(--color-signal-done);
  }

  .missing {
    color: var(--color-signal-your-turn);
  }

  .settingUp {
    color: var(--color-signal-working);
  }

  .failed,
  .notRunning {
    color: var(--color-feedback-error);
  }

  .settingUp .lamp {
    animation: blink var(--motion-pulse) ease-in-out infinite;
  }

  @keyframes blink {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .settingUp .lamp {
      animation: none;
    }
  }

  /* In line with the sentence, behind the lamp. */
  .more {
    padding-left: var(--space-16);
    color: var(--color-text-muted);
  }

  .more > :global(*) {
    margin-top: var(--space-4);
  }

  progress {
    display: block;
    width: 100%;
    height: 4px;
    margin: var(--space-6) 0;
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

  summary {
    cursor: pointer;
  }

  pre {
    max-height: 160px;
    margin: var(--space-6) 0 0;
    overflow: auto;
    font-size: var(--font-size-xs);
    white-space: pre-wrap;
  }
</style>
