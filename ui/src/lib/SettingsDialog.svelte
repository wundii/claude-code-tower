<script lang="ts">
  // Everything that can be set in Tower (spec 0025): the rubrics on the left, what they hold
  // on the right, and a search over all of them. Every change counts at once.
  import DialogFrame from './DialogFrame.svelte';
  import type { Translate } from './i18n';
  import type { KeptSwitch } from './keptSwitch.svelte';
  import type { SettingsState } from './settings.svelte';
  import { findSettings, type Rubric, type SettingId } from './settingsIndex';
  import SettingsAccounts from './SettingsAccounts.svelte';
  import SettingsCode from './SettingsCode.svelte';
  import SettingsDictation from './SettingsDictation.svelte';
  import SettingsDisplay from './SettingsDisplay.svelte';
  import SettingsHooks from './SettingsHooks.svelte';
  import SettingsLinks from './SettingsLinks.svelte';
  import SettingsMergeRequests from './SettingsMergeRequests.svelte';
  import SettingsPlugins from './SettingsPlugins.svelte';
  import SettingsSessions from './SettingsSessions.svelte';
  import TextField from './TextField.svelte';
  import type { TextSizeState } from './textSize.svelte';

  let {
    settings,
    textSize,
    bashChanges,
    gitLogSplit,
    t,
  }: {
    settings: SettingsState;
    textSize: TextSizeState;
    bashChanges: KeptSwitch;
    gitLogSplit: KeptSwitch;
    t: Translate;
  } = $props();

  let field = $state<HTMLInputElement>();

  const { accounts, dictation, links, forges, code, plugins, hooks, newSession } = $derived(
    settings.parts,
  );
  const searching = $derived(settings.query.trim() !== '');
  const found = $derived(searching ? findSettings(settings.query, t) : []);
  /** The rubrics by their name in the language of Tower (spec 0025, A2a). */
  const rubrics = $derived(
    [...settings.rubrics].sort((one, other) => t(one.title).localeCompare(t(other.title))),
  );
  /** The rubrics to show: the one that is picked, or all with a hit. */
  const shown = $derived(
    rubrics.filter(({ rubric }) =>
      searching ? found.some((hit) => hit.rubric === rubric) : rubric === settings.rubric,
    ),
  );
  const query = $derived(searching ? settings.query : '');

  $effect(() => field?.focus());

  function shows(id: SettingId): boolean {
    return !searching || found.some((hit) => hit.id === id);
  }

  /** A search is taken back before the dialog closes. */
  function onEscape() {
    if (settings.query !== '') settings.query = '';
    else settings.close();
  }
</script>

{#snippet icon(rubric: Rubric)}
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
    {#if rubric === 'display'}
      <rect x="1.5" y="2.5" width="13" height="9" rx="1.5" />
      <path d="M5.5 14h5M8 11.5V14" />
    {:else if rubric === 'dictation'}
      <rect x="5.5" y="1.5" width="5" height="8" rx="2.5" />
      <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2" />
    {:else if rubric === 'links'}
      <path
        d="M6.5 9.5l3-3M7 4.5l1.2-1.2a2.8 2.8 0 0 1 4 4L11 8.5M9 11.5l-1.2 1.2a2.8 2.8 0 0 1-4-4L5 7.5"
      />
    {:else if rubric === 'code'}
      <path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5M9 3l-2 10" />
    {:else if rubric === 'plugins'}
      <path d="M6 1.5v3M10 1.5v3M3.5 4.5h9v3a4.5 4.5 0 0 1-9 0zM8 12v2.5" />
    {:else if rubric === 'sessions'}
      <path d="M2.5 3.5h11v7.5H7l-3 2.5v-2.5H2.5z" />
    {:else if rubric === 'hooks'}
      <circle cx="8" cy="3" r="1.5" />
      <path d="M8 4.5v6.5a2.5 2.5 0 0 1-5 0V9.5" />
    {:else if rubric === 'mergeRequests'}
      <circle cx="4.5" cy="3.5" r="1.8" />
      <circle cx="4.5" cy="12.5" r="1.8" />
      <circle cx="11.5" cy="12.5" r="1.8" />
      <path d="M4.5 5.3v5.4M11.5 10.7V7a2.5 2.5 0 0 0-2.5-2.5H7M8.5 3l-1.5 1.5L8.5 6" />
    {:else}
      <circle cx="8" cy="5.5" r="3" />
      <path d="M2.5 14a5.5 5.5 0 0 1 11 0" />
    {/if}
  </svg>
{/snippet}

{#snippet content(rubric: Rubric)}
  {#if rubric === 'display'}
    <SettingsDisplay {textSize} {bashChanges} {gitLogSplit} {shows} {query} {t} />
  {:else if rubric === 'dictation' && dictation}
    <SettingsDictation state={dictation} {shows} {query} {t} />
  {:else if rubric === 'links' && links}
    <SettingsLinks {links} {shows} {query} {t} />
  {:else if rubric === 'accounts'}
    <SettingsAccounts {accounts} {t} />
  {:else if rubric === 'mergeRequests' && forges}
    <SettingsMergeRequests {forges} {query} {t} />
  {:else if rubric === 'code' && code}
    <SettingsCode servers={code} {shows} {query} {t} />
  {:else if rubric === 'plugins' && plugins}
    <SettingsPlugins {plugins} {t} />
  {:else if rubric === 'hooks' && hooks}
    <SettingsHooks {hooks} {shows} {t} />
  {:else if rubric === 'sessions' && newSession}
    <SettingsSessions {newSession} {shows} {query} {t} />
  {/if}
{/snippet}

<DialogFrame
  name="settings"
  step="l"
  title={t('settings.title')}
  {t}
  onClose={() => settings.close()}
  {onEscape}
>
  {#snippet head()}
    <TextField
      class="settings-find"
      search
      size="lg"
      clear={t('sidebar.filter.clear')}
      placeholder={t('settings.search')}
      aria-label={t('settings.search')}
      bind:element={field}
      bind:value={settings.query}
    />
  {/snippet}

  <div class="columns">
    <nav aria-label={t('settings.rubrics')}>
      {#each rubrics as { rubric, title } (rubric)}
        <button
          type="button"
          aria-current={!searching && rubric === settings.rubric}
          onclick={() => settings.go(rubric)}
        >
          {@render icon(rubric)}
          {t(title)}
        </button>
      {/each}
    </nav>
    <div class="page">
      {#each shown as { rubric, title } (rubric)}
        <section class="rubric">
          <h3>{t(title)}</h3>
          {@render content(rubric)}
        </section>
      {:else}
        <p class="none" role="status">{t('settings.none')}</p>
      {/each}
    </div>
  </div>
</DialogFrame>

<style>
  :global(.settings-find) {
    width: 280px;
  }

  .columns {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  /* The rubrics run from the colour line of the dialog: the picked one glows from there. */
  nav {
    flex: 0 0 196px;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-12) var(--space-10) var(--space-12) 0;
    background: var(--color-surface-chrome);
    border-right: 1px solid var(--color-surface-line);
  }

  nav button {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    padding: var(--space-8) var(--space-12) var(--space-8) var(--space-20);
    font: inherit;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
    text-align: left;
    cursor: pointer;
    background: none;
    border: 0;
    border-radius: 0 var(--radius-lg) var(--radius-lg) 0;
  }

  nav svg {
    flex: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  nav button:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  nav button[aria-current='true'] {
    color: var(--color-text-strong);
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent),
      transparent 90%
    );
  }

  nav button[aria-current='true'] svg {
    color: var(--color-brand-primary);
  }

  .page {
    flex: 1;
    min-width: 0;
    padding: var(--space-16) var(--space-24) var(--space-24);
    overflow-y: auto;
  }

  .rubric + .rubric {
    margin-top: var(--space-24);
  }

  h3 {
    margin: 0 0 var(--space-4);
    font-size: var(--font-size-xl);
    font-weight: var(--font-weight-bold);
    color: var(--color-text-strong);
  }

  .none {
    margin: 0;
    padding: var(--space-32) 0;
    color: var(--color-text-muted);
  }
</style>
