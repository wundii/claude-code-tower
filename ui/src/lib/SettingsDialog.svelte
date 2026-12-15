<script lang="ts">
  // Everything that can be set in Tower (spec 0025): the rubrics on the left, what they hold
  // on the right, and a search over all of them. Every change counts at once.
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

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;

    if (settings.query !== '') settings.query = '';
    else settings.close();
  }
</script>

<svelte:window onkeydown={onKeydown} />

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

<!-- A click on the dimmed window around the dialog closes it, like Escape. -->
<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) settings.close();
  }}
>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <header>
      <h2 id="settings-title">{t('settings.title')}</h2>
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
      <button
        class="close"
        type="button"
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={() => settings.close()}
      >
        ×
      </button>
    </header>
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
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    place-items: center;
    padding: 24px;
    background: color-mix(in srgb, var(--color-surface-ink) 70%, transparent);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    width: min(880px, 100%);
    height: min(640px, calc(100vh - 48px));
    overflow: hidden;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 13px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-secondary) 35%, transparent),
      0 24px 60px rgb(0 0 0 / 60%),
      0 0 30px color-mix(in srgb, var(--color-brand-secondary) 25%, transparent);
    animation: arrive 240ms ease-out both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  header {
    flex: none;
    display: flex;
    gap: 14px;
    align-items: center;
    padding: 12px 14px 12px 20px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 700;
    color: var(--color-text-strong);
  }

  input {
    flex: 0 1 260px;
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

  .close {
    width: 30px;
    height: 30px;
    margin-left: auto;
    font-size: 19px;
    line-height: 1;
    color: var(--color-text-muted);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 8px;
  }

  .close:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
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

  @media (prefers-reduced-motion: reduce) {
    .dialog {
      animation: none;
    }
  }
</style>
