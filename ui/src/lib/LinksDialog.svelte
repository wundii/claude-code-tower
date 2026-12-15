<script lang="ts">
  // Sets in which browser and profile links open, and which domains have a profile of their
  // own (spec 0024). Every choice counts at once.
  import type { Translate } from './i18n';
  import type { LinkSetupState } from './linkSetup.svelte';
  import SelectMenu from './SelectMenu.svelte';

  let { links, t }: { links: LinkSetupState; t: Translate } = $props();

  let dialog = $state<HTMLDivElement>();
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

  $effect(() => dialog?.focus());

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

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') links.close();
  }}
/>

<!-- A click on the dimmed window around the dialog closes it, like Escape. -->
<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) links.close();
  }}
>
  <div
    class="dialog"
    role="dialog"
    aria-modal="true"
    aria-labelledby="links-title"
    tabindex="-1"
    bind:this={dialog}
  >
    <div class="head">
      <h2 id="links-title">{t('links.title')}</h2>
      <button
        class="close"
        type="button"
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={() => links.close()}
      >
        ×
      </button>
    </div>
    <p>{t('links.intro')}</p>

    {#if settings}
      <section class="row">
        <h3>{t('links.browser')}</h3>
        <SelectMenu
          label={t('links.browser')}
          options={browserChoices}
          value={settings.browser ?? ''}
          onPick={(browser) => void links.chooseBrowser(browser === '' ? null : browser)}
        />
      </section>

      {#if profiles.length > 0}
        <section class="row">
          <h3>{t('links.profile')}</h3>
          <SelectMenu
            label={t('links.profile')}
            options={[{ value: '', label: t('links.last_profile') }, ...choices(settings.profile)]}
            value={settings.profile ?? ''}
            onPick={(profile) => void links.chooseProfile(profile === '' ? null : profile)}
          />
        </section>

        <section class="domains">
          <div>
            <h3>{t('links.domains')}</h3>
            <p>{t('links.domains_hint')}</p>
          </div>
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
                class="close"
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
            <button class="action" type="submit">{t('links.add')}</button>
          </form>
        </section>
      {/if}
    {/if}

    {#if links.problem}
      <p class="error" role="alert">{t(links.problem)}</p>
    {/if}
  </div>
</div>

<style>
  /* The dialog itself does not scroll: that would cut off the lists of the choices. */
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 24px;
    overflow-y: auto;
    background: color-mix(in srgb, var(--color-surface-ink) 70%, transparent);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(560px, 100%);
    padding: 18px;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    outline: none;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-primary) 35%, transparent),
      0 24px 60px color-mix(in srgb, var(--color-surface-ink) 60%, transparent),
      0 0 30px color-mix(in srgb, var(--color-brand-primary) 25%, transparent);
    animation: arrive 240ms ease-out both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  .head,
  .row,
  .domain {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }

  .row,
  .domains {
    padding: 10px 13px;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line);
    border-radius: 10px;
  }

  .domains {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  h2 {
    margin: 0;
    font-size: 18px;
    font-style: italic;
    font-weight: 800;
    color: var(--color-text-strong);
  }

  h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--color-text-strong);
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.45;
    color: var(--color-text-muted);
  }

  .name {
    flex: 1;
    min-width: 0;
    font-family: var(--font-code);
    font-size: 13px;
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
  }

  input {
    flex: 1;
    min-width: 0;
    height: 32px;
    padding: 0 10px;
    font-family: var(--font-code);
    font-size: 13px;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
  }

  input::placeholder {
    color: var(--color-text-faint);
  }

  button {
    cursor: pointer;
  }

  .close {
    flex: none;
    width: 28px;
    height: 28px;
    font-size: 18px;
    line-height: 1;
    color: var(--color-text-muted);
    background: none;
    border: none;
    border-radius: 7px;
  }

  .close:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-line);
  }

  .action {
    flex: none;
    min-height: 32px;
    padding: 0 13px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    color: var(--color-text-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
  }

  .action:hover {
    border-color: var(--color-brand-secondary);
  }

  .error {
    color: var(--color-feedback-error);
  }

  @media (prefers-reduced-motion: reduce) {
    .dialog {
      animation: none;
    }
  }
</style>
