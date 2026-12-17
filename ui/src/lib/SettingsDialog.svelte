<script lang="ts">
  // Everything that can be set in Tower (spec 0025): the rubrics on the left, what they hold
  // on the right, and a search over all of them. Every change counts at once.
  import DialogFrame from './DialogFrame.svelte';
  import type { Translate } from './i18n';
  import type { KeptSwitch } from './keptSwitch.svelte';
  import type { SettingsState } from './settings.svelte';
  import { findSettings, type Rubric, type SettingId } from './settingsIndex';
  import SettingsAccounts from './SettingsAccounts.svelte';
  import SettingsDictation from './SettingsDictation.svelte';
  import SettingsDisplay from './SettingsDisplay.svelte';
  import SettingsLinks from './SettingsLinks.svelte';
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

  const { accounts, dictation, links } = $derived(settings.parts);
  const searching = $derived(settings.query.trim() !== '');
  const found = $derived(searching ? findSettings(settings.query, t) : []);
  /** The rubrics to show: the one that is picked, or all with a hit. */
  const shown = $derived(
    settings.rubrics.filter(({ rubric }) =>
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

{#snippet content(rubric: Rubric)}
  {#if rubric === 'display'}
    <SettingsDisplay {textSize} {bashChanges} {gitLogSplit} {shows} {query} {t} />
  {:else if rubric === 'dictation' && dictation}
    <SettingsDictation state={dictation} {shows} {query} {t} />
  {:else if rubric === 'links' && links}
    <SettingsLinks {links} {shows} {query} {t} />
  {:else if rubric === 'accounts'}
    <SettingsAccounts {accounts} {t} />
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
    <input
      type="text"
      role="searchbox"
      autocomplete="off"
      spellcheck="false"
      placeholder={t('settings.search')}
      aria-label={t('settings.search')}
      bind:this={field}
      bind:value={settings.query}
    />
  {/snippet}

  <div class="columns">
    <nav aria-label={t('settings.rubrics')}>
      {#each settings.rubrics as { rubric, title } (rubric)}
        <button
          type="button"
          aria-current={!searching && rubric === settings.rubric}
          onclick={() => settings.go(rubric)}
        >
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
  input {
    width: 260px;
    min-width: 0;
    height: 32px;
    padding: 0 12px;
    font: inherit;
    font-size: 13px;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
  }

  input:focus {
    border-color: var(--color-brand-secondary);
    outline: none;
  }

  input::placeholder {
    color: var(--color-text-faint);
  }

  .columns {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  nav {
    flex: 0 0 196px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px 10px;
    background: var(--color-surface-chrome);
    border-right: 1px solid var(--color-surface-line);
  }

  nav button {
    padding: 8px 12px;
    font: inherit;
    font-size: 14px;
    font-weight: 500;
    color: var(--color-text-muted);
    text-align: left;
    cursor: pointer;
    background: none;
    border: 0;
    border-radius: 8px;
  }

  nav button:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  nav button[aria-current='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-primary) 24%, transparent);
    box-shadow: inset 3px 0 var(--color-brand-primary);
  }

  .page {
    flex: 1;
    min-width: 0;
    padding: 18px 26px 26px;
    overflow-y: auto;
  }

  .rubric + .rubric {
    margin-top: 22px;
  }

  h3 {
    margin: 0 0 4px;
    font-size: 18px;
    font-weight: 700;
    color: var(--color-text-strong);
  }

  .none {
    margin: 0;
    padding: 30px 0;
    color: var(--color-text-muted);
  }
</style>
