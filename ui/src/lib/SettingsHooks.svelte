<script lang="ts">
  // The tools in the hooks of Claude Code (spec 0046), built like the plugins: a card on top
  // says which tools have an update, below it all tools stand as a quiet list with the hooks
  // they hang in, their source and their version. The one thing to set is the repository of
  // a tool whose source Tower cannot tell.
  import Button from './Button.svelte';
  import type { HookTool, HookUse } from './bridge';
  import type { HookToolsState } from './hookTools.svelte';
  import type { Translate } from './i18n';
  import type { SettingId } from './settingsIndex';
  import TextField from './TextField.svelte';

  let {
    hooks,
    shows = () => true,
    t,
  }: {
    hooks: HookToolsState;
    shows?: (id: SettingId) => boolean;
    t: Translate;
  } = $props();

  /** The name of the tool whose repository is being written. */
  let naming = $state<string | null>(null);

  /** The tools with a newer version, each with that version. */
  const updates = $derived(
    hooks.list.flatMap((tool) =>
      tool.state.kind === 'available' ? [{ tool, version: tool.state.version }] : [],
    ),
  );

  function where(uses: HookUse[]): string {
    return uses
      .map(({ event, matcher }) => (matcher == null ? event : `${event} · ${matcher}`))
      .join(', ');
  }

  /** The source in words. A repository is named by its address. */
  function sourceOf(tool: HookTool): string | null {
    switch (tool.source?.kind) {
      case 'crate':
        return t('hooks.source.crate', { name: tool.source.name });
      case 'npm':
        return t('hooks.source.npm', { name: tool.source.name });
      case 'system':
        return t('hooks.source.system', { name: tool.source.name });
      case 'repository':
        return `github.com/${tool.source.name}`;
      default:
        return null;
    }
  }

  /** What the version says about itself, for the tooltip. */
  function standing(tool: HookTool): string | undefined {
    if (tool.version == null) return t('hooks.version_unknown');
    if (tool.state.kind === 'available') {
      return t('hooks.available', { version: tool.state.version });
    }

    return tool.state.kind === 'current' ? t('hooks.current') : undefined;
  }

  /** Only a tool that tells its version can be compared, and only if Tower found no source. */
  function takesRepository(tool: HookTool): boolean {
    return tool.version != null && (tool.source == null || tool.source.kind === 'repository');
  }

  async function name(tool: HookTool, repository: string) {
    await hooks.setRepository(tool.name, repository);
    // The field stays while it says what was wrong with the text.
    if (hooks.problem?.tool !== tool.name) naming = null;
  }

  function onKey(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;

    // Only the field closes, not the settings.
    event.stopPropagation();
    naming = null;
  }
</script>

{#snippet outside()}
  <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
    <path
      d="M5.5 3H11v5.5M11 3 3.5 10.5"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
{/snippet}

{#if shows('hooks')}
  <p class="about">{t('hooks.hint')}</p>
  {#if hooks.list.length > 0}
    <section aria-label={t('settings.rubric.hooks')}>
      {#if updates.length > 0}
        <div class="card">
          <p class="headline">
            {updates.length === 1
              ? t('hooks.summary_update')
              : t('hooks.summary_updates', { count: `${updates.length}` })}
          </p>
          {#each updates as { tool, version } (tool.path ?? tool.name)}
            <div class="update">
              <span class="name">{tool.name}</span>
              <span class="step">
                {tool.version}
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
                  <path
                    d="M2.5 7h9M8 3.5 11.5 7 8 10.5"
                    stroke="currentColor"
                    stroke-width="1.3"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <span class="next">{version}</span>
              </span>
              {#if tool.releasePage != null}
                {@const page = tool.releasePage}
                <Button
                  variant="link"
                  size="sm"
                  aria-label="{t('hooks.release')}: {tool.name}"
                  onclick={() => hooks.open(page)}
                >
                  {t('hooks.release')}
                  {@render outside()}
                </Button>
              {/if}
            </div>
          {/each}
        </div>
      {/if}

      <h4>
        {t('hooks.tools')}
        <span class="count">{hooks.list.length}</span>
      </h4>
      <ul>
        {#each hooks.list as tool (tool.path ?? tool.name)}
          {@const source = sourceOf(tool)}
          <li class={tool.state.kind}>
            <span class="name" title={tool.path ?? t('hooks.not_found')}>{tool.name}</span>
            <span class="where" title={where(tool.uses)}>{where(tool.uses)}</span>
            <span class="source">
              {#if tool.path == null}
                {t('hooks.not_found')}
              {:else if source != null && tool.sourcePage != null}
                {@const page = tool.sourcePage}
                <Button variant="link" size="sm" title={page} onclick={() => hooks.open(page)}>
                  {source}
                </Button>
              {:else if source != null}
                {source}
              {:else if tool.version == null}
                {t('hooks.script')}
              {/if}
              {#if takesRepository(tool) && naming !== tool.name}
                <Button
                  variant="quiet"
                  size="sm"
                  aria-label="{t(
                    source == null ? 'hooks.name_source' : 'hooks.change_source',
                  )}: {tool.name}"
                  onclick={() => (naming = tool.name)}
                >
                  {t(source == null ? 'hooks.name_source' : 'hooks.change_source')}
                </Button>
              {/if}
            </span>
            <span class="version" title={standing(tool)}>{tool.version ?? '–'}</span>
            {#if naming === tool.name}
              <div class="naming">
                <TextField
                  class="repository"
                  size="lg"
                  code
                  autofocus
                  value={tool.source?.kind === 'repository' ? tool.source.name : ''}
                  placeholder={t('hooks.repository_placeholder')}
                  aria-label="{t('hooks.repository')}: {tool.name}"
                  onkeydown={onKey}
                  onchange={(event) => void name(tool, event.currentTarget.value)}
                />
                {#if hooks.problem?.tool === tool.name}
                  <p class="problem" role="alert">{t(hooks.problem.text)}</p>
                {/if}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {:else}
    <p class="state" role="status">{t(hooks.reading ? 'hooks.reading' : 'hooks.none')}</p>
  {/if}
{/if}

<style>
  p {
    margin: 0;
  }

  .about {
    max-width: 58ch;
    line-height: 1.45;
    color: var(--color-text-muted);
  }

  section {
    margin-top: var(--space-12);
  }

  /* What there is to do. The edge says that something waits. */
  .card {
    padding: var(--space-12) var(--space-16);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
    box-shadow: inset 3px 0 var(--color-signal-your-turn);
  }

  .headline {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .update {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    min-height: 36px;
    margin-top: var(--space-4);
    border-top: 1px solid var(--color-surface-line);
  }

  .headline + .update {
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

  section > h4:first-child {
    margin-top: var(--space-16);
  }

  .count {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-faint);
  }

  /* One grid for all rows, so hooks, sources and versions stand in columns. */
  ul {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) minmax(0, 4fr) auto;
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
    min-height: 32px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  .where,
  .source {
    overflow: hidden;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .where {
    font-family: var(--font-code);
  }

  .source {
    display: flex;
    gap: var(--space-4);
    align-items: center;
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

  .naming {
    grid-column: 1 / -1;
    padding-bottom: var(--space-10);
  }

  .naming :global(.repository) {
    width: 320px;
    max-width: 100%;
  }

  .problem {
    margin-top: var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-feedback-error);
  }

  .state {
    padding: var(--space-24) 0;
    color: var(--color-text-faint);
  }
</style>
