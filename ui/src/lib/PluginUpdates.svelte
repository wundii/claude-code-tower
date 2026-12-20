<script lang="ts">
  // The plugins of Claude Code on the start page: which are installed, in which version,
  // and for which there is an update (spec 0020). The command that updates one can be copied.
  import type { Translate } from './i18n';
  import type { PluginUpdatesState } from './pluginUpdates.svelte';

  let { plugins, t }: { plugins: PluginUpdatesState; t: Translate } = $props();

  /** How long a button says that its command was copied. */
  const COPIED_MS = 1500;

  /** The rows that stand in while the plugins are checked: how wide a name and a marketplace are. */
  const PLACEHOLDERS = [
    { name: 128, marketplace: 150 },
    { name: 96, marketplace: 172 },
    { name: 150, marketplace: 118 },
  ];

  /** The id of the plugin whose command was just copied. */
  let copiedId = $state<string | null>(null);

  const found = $derived(plugins.found);

  async function copy(id: string, command: string) {
    await navigator.clipboard.writeText(command);

    copiedId = id;
    setTimeout(() => {
      if (copiedId === id) copiedId = null;
    }, COPIED_MS);
  }
</script>

{#if plugins.checking}
  <!-- The card it will be, with bars where the plugins will stand. -->
  <section class="waiting" aria-label={t('plugins.title')}>
    <header>
      <h2>{t('plugins.title')}</h2>
      <span class="summary" role="status">{t('plugins.checking')}</span>
    </header>
    <ul aria-hidden="true">
      {#each PLACEHOLDERS as row (row.name)}
        <li>
          <div class="line">
            <span class="name"><i class="skeleton-bar" style:width="{row.name}px"></i></span>
            <span class="marketplace">
              <i class="skeleton-bar" style:width="{row.marketplace}px"></i>
            </span>
            <span class="version"><i class="skeleton-bar" style:width="38px"></i></span>
            <span class="state skeleton-bar">&nbsp;</span>
          </div>
        </li>
      {/each}
    </ul>
  </section>
{:else if found !== null}
  <section aria-label={t('plugins.title')}>
    <header>
      <h2>{t('plugins.title')}</h2>
      <span class="summary" class:updates={plugins.updates > 0}>
        {plugins.updates > 0
          ? t('plugins.summary_updates', { count: `${plugins.updates}` })
          : t('plugins.summary_current', { count: `${found.plugins.length}` })}
      </span>
    </header>

    <ul>
      {#each found.plugins as plugin (plugin.id)}
        {@const state = plugin.state}
        <li class={state.kind}>
          <div class="line">
            <span class="name">{plugin.name}</span>
            <span class="marketplace">{plugin.marketplace}</span>
            <span class="version">{plugin.version}</span>
            <span class="state">
              {#if state.kind === 'available'}
                {state.version != null
                  ? t('plugins.available', { version: state.version })
                  : t('plugins.available_unnamed')}
              {:else if state.kind === 'current'}
                {t('plugins.current')}
              {:else}
                {t('plugins.unknown')}
              {/if}
            </span>
          </div>
          {#if state.kind === 'available'}
            <div class="command">
              <code>{state.command}</code>
              <button
                type="button"
                class:copied={copiedId === plugin.id}
                onclick={() => void copy(plugin.id, state.command)}
              >
                {copiedId === plugin.id ? t('console.code.copied') : t('console.code.copy')}
              </button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>

    {#if plugins.updates > 0}
      <p class="hint">{t('plugins.update_hint')}</p>
    {/if}
    {#if found.unreachable.length > 0}
      <p class="hint stale">
        {t('plugins.stale', { marketplaces: found.unreachable.join(', ') })}
      </p>
    {/if}
  </section>
{/if}

<style>
  /* A row while it checks is laid out like a row with a plugin, so nothing moves when the
     plugins come: the bars stand where the name, the marketplace and the version will be,
     and the state is already its pill. */
  .waiting i {
    display: inline-block;
    max-width: 100%;
    height: 0.72em;
  }

  /* The card comes after a moment, so a check that ends at once does not flicker. */
  .waiting {
    opacity: 0;
    animation: appear var(--motion-fast) var(--ease) 180ms forwards;
  }

  /* While it checks, nothing is known yet: no colour of a result. */
  .waiting .summary {
    color: var(--color-text-faint);
  }

  @keyframes appear {
    to {
      opacity: 1;
    }
  }

  section {
    padding: var(--space-16) var(--space-16);
    font-size: var(--font-size-md);
    text-align: left;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  header {
    display: flex;
    gap: var(--space-12);
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: var(--space-8);
  }

  h2 {
    margin: 0;
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-faint);
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .summary {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-feedback-success);
  }

  .summary.updates {
    color: var(--color-signal-your-turn);
  }

  ul {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  li {
    padding: var(--space-8) 0;
    border-top: 1px solid var(--color-surface-line);
  }

  .line {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: var(--space-2) var(--space-16);
    align-items: baseline;
  }

  .name {
    overflow: hidden;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .marketplace {
    grid-row: 2;
    grid-column: 1;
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
  }

  .state {
    --tone: var(--color-text-faint);

    min-width: 118px;
    padding: 0 var(--space-8);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--tone);
    text-align: center;
    background: color-mix(in srgb, var(--tone) var(--tint-hover), transparent);
    border-radius: var(--radius-full);
  }

  .current .state {
    --tone: var(--color-feedback-success);
  }

  .available .state {
    --tone: var(--color-signal-your-turn);
  }

  .command {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    padding: var(--space-6) var(--space-6) var(--space-6) var(--space-10);
    margin-top: var(--space-8);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-md);
  }

  code {
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    white-space: nowrap;
    user-select: text;
  }

  button {
    flex: none;
    padding: var(--space-4) var(--space-8);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    cursor: pointer;
    background: transparent;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  button:hover {
    background: var(--color-surface-hover);
  }

  button.copied {
    color: var(--color-feedback-success);
  }

  .hint {
    margin: var(--space-8) 0 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .stale {
    color: var(--color-signal-your-turn);
  }
</style>
