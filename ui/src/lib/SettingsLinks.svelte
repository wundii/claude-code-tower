<script lang="ts">
  // In which browser and profile links open, and which domains have a profile of their own
  // (spec 0024). Every choice counts at once.
  import type { Translate } from './i18n';
  import type { LinkSetupState } from './linkSetup.svelte';
  import SelectMenu from './SelectMenu.svelte';
  import SettingRow from './SettingRow.svelte';
  import type { SettingId } from './settingsIndex';

  let {
    links,
    shows = () => true,
    query = '',
    t,
  }: {
    links: LinkSetupState;
    /** Which settings the search leaves. */
    shows?: (id: SettingId) => boolean;
    query?: string;
    t: Translate;
  } = $props();

  let domain = $state('');
  /** The profile picked for the new domain; the first one until then. */
  let picked = $state<string | null>(null);

  const settings = $derived(links.setup?.settings);
  const browsers = $derived(links.setup?.browsers ?? []);
  const profiles = $derived(
    browsers.find((browser) => browser.id === settings?.browser)?.profiles ?? [],
  );
  const browserChoices = $derived([
    { value: '', label: t('links.system') },
    ...browsers.map((browser) => ({ value: browser.id, label: browser.name })),
  ]);
  const newProfile = $derived(
    profiles.find((profile) => profile.id === picked)?.id ?? profiles[0]?.id ?? '',
  );

  /** The profiles to choose from. One that is set but gone stands there as missing. */
  function choices(chosen: string | null | undefined): { value: string; label: string }[] {
    const all = profiles.map((profile) => ({ value: profile.id, label: profile.name }));
    const gone = chosen != null && !all.some((choice) => choice.value === chosen);

    return gone ? [{ value: chosen, label: t('links.profile_gone') }, ...all] : all;
  }

  async function add(event: SubmitEvent) {
    event.preventDefault();

    if (await links.setDomain(domain.trim(), newProfile)) domain = '';
  }
</script>

{#if query === ''}<p class="intro">{t('links.intro')}</p>{/if}

{#if settings}
  {#if shows('browser')}
    <SettingRow title={t('links.browser')} {query}>
      <SelectMenu
        label={t('links.browser')}
        options={browserChoices}
        value={settings.browser ?? ''}
        onPick={(browser) => void links.chooseBrowser(browser === '' ? null : browser)}
      />
    </SettingRow>
  {/if}

  {#if profiles.length === 0}
    {#if shows('profile') || shows('domains')}
      <p class="later">{t('settings.links_need_browser')}</p>
    {/if}
  {:else}
    {#if shows('profile')}
      <SettingRow title={t('links.profile')} {query}>
        <SelectMenu
          label={t('links.profile')}
          options={[{ value: '', label: t('links.last_profile') }, ...choices(settings.profile)]}
          value={settings.profile ?? ''}
          onPick={(profile) => void links.chooseProfile(profile === '' ? null : profile)}
        />
      </SettingRow>
    {/if}

    {#if shows('domains')}
      <SettingRow title={t('links.domains')} hint={t('links.domains_hint')} tall {query}>
        <div class="domains">
          {#each settings.domains as entry (entry.domain)}
            <div class="domain">
              <span class="name">{entry.domain}</span>
              <SelectMenu
                label={t('links.domain_profile', { domain: entry.domain })}
                options={choices(entry.profile)}
                value={entry.profile}
                onPick={(profile) => void links.setDomain(entry.domain, profile)}
              />
              <button
                class="remove"
                type="button"
                title={t('links.remove', { domain: entry.domain })}
                aria-label={t('links.remove', { domain: entry.domain })}
                onclick={() => void links.removeDomain(entry.domain)}
              >
                ×
              </button>
            </div>
          {/each}
          <form class="domain" onsubmit={add}>
            <input
              type="text"
              required
              bind:value={domain}
              placeholder="github.com"
              aria-label={t('links.domain')}
            />
            <SelectMenu
              label={t('links.new_profile')}
              options={choices(null)}
              value={newProfile}
              onPick={(profile) => (picked = profile)}
            />
            <button class="view-button" type="submit">{t('links.add')}</button>
          </form>
        </div>
      </SettingRow>
    {/if}
  {/if}
{/if}

{#if links.problem}
  <p class="error" role="alert">{t(links.problem)}</p>
{/if}

<style>
  p {
    margin: 0;
    font-size: var(--font-size-md);
    line-height: 1.45;
    color: var(--color-text-muted);
  }

  .intro {
    margin-bottom: var(--space-4);
  }

  .later {
    padding: var(--space-12) 0;
  }

  .domains {
    display: flex;
    flex-direction: column;
    gap: var(--space-10);
  }

  .domain {
    display: flex;
    gap: var(--space-10);
    align-items: center;
  }

  .name {
    flex: 1;
    min-width: 0;
    font-family: var(--font-code);
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
  }

  input {
    flex: 1;
    min-width: 0;
    height: 32px;
    padding: 0 var(--space-10);
    font-family: var(--font-code);
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  input::placeholder {
    color: var(--color-text-faint);
  }

  .remove {
    flex: none;
    width: 28px;
    height: 28px;
    font-size: var(--font-size-xl);
    line-height: 1;
    color: var(--color-text-muted);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: var(--radius-md);
  }

  .remove:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-line);
  }

  .error {
    padding: var(--space-8) 0;
    color: var(--color-feedback-error);
  }
</style>
