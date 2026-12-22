<script lang="ts">
  // The plugins of Claude Code in the settings (spec 0020). A card on top says what there is
  // to do: which plugins have an update, with a button that copies the command. Below it all
  // installed plugins stand as a quiet list.
  import Button from './Button.svelte';
  import type { Translate } from './i18n';
  import type { PluginUpdatesState } from './pluginUpdates.svelte';

  let { plugins, t }: { plugins: PluginUpdatesState; t: Translate } = $props();

  /** How long a button says that its command was copied. */
  const COPIED_MS = 1500;

  /** The rows that stand in while the plugins are checked: how wide a name and a marketplace are. */
  const PLACEHOLDERS = [
    { name: 128, marketplace: 118 },
    { name: 96, marketplace: 150 },
    { name: 150, marketplace: 96 },
  ];

  /** What stands for all commands at once where one of them is named. */
  const ALL = '\n';

  /** The id of the plugin whose command was just copied, or `ALL`. */
  let copiedId = $state<string | null>(null);

  const found = $derived(plugins.found);
  /** The plugins with an update, each with its command. */
  const updates = $derived(
    (found?.plugins ?? []).flatMap((plugin) =>
      plugin.state.kind === 'available' ? [{ plugin, state: plugin.state }] : [],
    ),
  );
  /** All plugins by name: where one stands does not change with its state. */
  const installed = $derived(
    [...(found?.plugins ?? [])].sort((one, other) => one.name.localeCompare(other.name)),
  );

  async function copy(id: string, command: string) {
    await navigator.clipboard.writeText(command);

    copiedId = id;
    setTimeout(() => {
      if (copiedId === id) copiedId = null;
    }, COPIED_MS);
  }
</script>

{#snippet copyButton(id: string, command: string, label: string, quiet: boolean)}
  <Button
    size="sm"
    variant={quiet ? 'quiet' : 'default'}
    tone={copiedId === id ? 'success' : quiet ? undefined : 'warning'}
    title={command}
    onclick={() => void copy(id, command)}
  >
    {copiedId === id ? t('console.code.copied') : label}
  </Button>
{/snippet}

{#if plugins.checking}
  <!-- The card and the list they will be, with bars where the plugins will stand. -->
  <section class="waiting" aria-label={t('plugins.title')}>
    <div class="card">
      <p class="headline" role="status">{t('plugins.checking')}</p>
    </div>
    <h4>{t('plugins.installed')}</h4>
    <ul aria-hidden="true">
      {#each PLACEHOLDERS as row (row.name)}
        <li>
          <span><i class="skeleton-bar" style:width="{row.name}px"></i></span>
          <span><i class="skeleton-bar" style:width="{row.marketplace}px"></i></span>
          <span class="version"><i class="skeleton-bar" style:width="38px"></i></span>
        </li>
      {/each}
    </ul>
  </section>
{:else if found !== null}
  <section aria-label={t('plugins.title')}>
    <div class="card" class:updates={updates.length > 0} class:current={updates.length === 0}>
      <header>
        <p class="headline">
          {updates.length === 0
            ? t('plugins.summary_current', { count: `${found.plugins.length}` })
            : updates.length === 1
              ? t('plugins.summary_update')
              : t('plugins.summary_updates', { count: `${updates.length}` })}
        </p>
        {#if updates.length > 1}
          {@render copyButton(
            ALL,
            updates.map((update) => update.state.command).join(' && '),
            t('plugins.copy_all'),
            true,
          )}
        {/if}
      </header>

      {#each updates as { plugin, state } (plugin.id)}
        <div class="update">
          <span class="name">{plugin.name}</span>
          {#if state.version != null}
            <span class="step" title={t('plugins.available', { version: state.version })}>
              {plugin.version}
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
                <path
                  d="M2.5 7h9M8 3.5 11.5 7 8 10.5"
                  stroke="currentColor"
                  stroke-width="1.3"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <span class="next">{state.version}</span>
            </span>
          {:else}
            <span class="step"><span class="next">{t('plugins.available_unnamed')}</span></span>
          {/if}
          {@render copyButton(plugin.id, state.command, t('plugins.copy_command'), false)}
        </div>
      {/each}

      {#if updates.length > 0}
        <p class="hint">{t('plugins.update_hint')}</p>
      {/if}
      {#if found.unreachable.length > 0}
        <p class="hint stale">
          {t('plugins.stale', { marketplaces: found.unreachable.join(', ') })}
        </p>
      {/if}
    </div>

    <h4>
      {t('plugins.installed')}
      <span class="count">{installed.length}</span>
    </h4>
    <ul>
      {#each installed as plugin (plugin.id)}
        <li class={plugin.state.kind}>
          <span class="name">{plugin.name}</span>
          <span class="marketplace">{plugin.marketplace}</span>
          <span
            class="version"
            title={plugin.state.kind === 'unknown' ? t('plugins.unknown') : undefined}
          >
            {plugin.version}
          </span>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  section {
    font-size: var(--font-size-md);
    text-align: left;
  }

  /* The card comes after a moment, so a check that ends at once does not flicker. */
  .waiting {
    opacity: 0;
    animation: appear var(--motion-fast) var(--ease) 180ms forwards;
  }

  .waiting i {
    display: inline-block;
    max-width: 100%;
    height: 0.72em;
  }

  @keyframes appear {
    to {
      opacity: 1;
    }
  }

  /* What there is to do. The edge says how it stands; while it checks, nothing is known. */
  .card {
    --edge: var(--color-surface-line-strong);

    padding: var(--space-12) var(--space-16);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
    box-shadow: inset 3px 0 var(--edge);
  }

  .card.updates {
    --edge: var(--color-signal-your-turn);
  }

  .card.current {
    --edge: var(--color-feedback-success);
  }

  header {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    justify-content: space-between;
  }

  .headline {
    margin: 0;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .waiting .headline {
    font-weight: var(--font-weight-normal);
    color: var(--color-text-faint);
  }

  .update {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    min-height: 36px;
    margin-top: var(--space-4);
    border-top: 1px solid var(--color-surface-line);
  }

  header + .update {
    margin-top: var(--space-10);
  }

  .update .name {
    flex: 1;
    font-weight: var(--font-weight-strong);
  }

  .name {
    min-width: 0;
    overflow: hidden;
    color: var(--color-text-normal);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .step {
    display: inline-flex;
    gap: var(--space-6);
    align-items: center;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    white-space: nowrap;
  }

  .next {
    color: var(--color-signal-your-turn);
  }

  .hint {
    margin: var(--space-8) 0 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .stale {
    color: var(--color-signal-your-turn);
  }

  h4 {
    display: flex;
    gap: var(--space-8);
    align-items: baseline;
    padding-bottom: var(--space-8);
    margin: var(--space-24) 0 0;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .count {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-faint);
  }

  /* One grid for all rows, so marketplaces and versions stand in columns. */
  ul {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr) auto;
    column-gap: var(--space-12);
    padding: 0;
    margin: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
    align-items: center;
    min-height: 30px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  .marketplace {
    overflow: hidden;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .version {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-align: right;
    white-space: nowrap;
  }

  /* Yellow is only the version that is behind. */
  .available .version {
    color: var(--color-signal-your-turn);
  }

  .unknown .version {
    color: var(--color-text-faint);
  }
</style>
