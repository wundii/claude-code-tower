import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import LinksDialog from './LinksDialog.svelte';
import { LinkSetupState } from './linkSetup.svelte';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

async function show() {
  const links = new LinkSetupState(createExampleBridge());
  await links.show();
  render(LinksDialog, { props: { links, t } });

  return links;
}

async function choose(label: string, from: string, to: string) {
  await fireEvent.click(screen.getByRole('button', { name: `${label}: ${from}` }));
  await fireEvent.click(screen.getByRole('option', { name: to }));
  // The list goes away with a movement.
  await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
}

async function chooseChrome(links: LinkSetupState) {
  await choose(t('links.browser'), t('links.system'), 'Google Chrome');
  await waitFor(() => expect(links.setup?.settings.browser).toBe('chrome'));
}

async function addDomain(domain: string) {
  await fireEvent.input(screen.getByLabelText(t('links.domain')), { target: { value: domain } });
  await fireEvent.click(screen.getByRole('button', { name: t('links.add') }));
}

describe('LinksDialog', () => {
  it('offers profiles once a browser is chosen', async () => {
    const links = await show();
    expect(screen.queryByText(t('links.profile'))).toBeNull();

    await chooseChrome(links);
    await choose(t('links.profile'), t('links.last_profile'), 'Arbeit');

    await waitFor(() => expect(links.setup?.settings.profile).toBe('Default'));
  });

  it('gives a domain its own profile, changes it and takes it away', async () => {
    const links = await show();
    await chooseChrome(links);
    await choose(t('links.new_profile'), 'Arbeit', 'Privat');

    await addDomain('github.com');

    const label = t('links.domain_profile', { domain: 'github.com' });
    await screen.findByRole('button', { name: `${label}: Privat` });
    expect((screen.getByLabelText(t('links.domain')) as HTMLInputElement).value).toBe('');

    await choose(label, 'Privat', 'Arbeit');
    await waitFor(() =>
      expect(links.setup?.settings.domains).toEqual([{ domain: 'github.com', profile: 'Default' }]),
    );

    await fireEvent.click(
      screen.getByRole('button', { name: t('links.remove', { domain: 'github.com' }) }),
    );
    await waitFor(() => expect(links.setup?.settings.domains).toEqual([]));
  });

  it('says that what was written is no domain and keeps it in the field', async () => {
    const links = await show();
    await chooseChrome(links);

    await addDomain('git hub');

    expect((await screen.findByRole('alert')).textContent).toBe(t('links.error.no_domain'));
    expect((screen.getByLabelText(t('links.domain')) as HTMLInputElement).value).toBe('git hub');
  });

  it('closes with Escape', async () => {
    const links = await show();

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(links.shown).toBe(false);
  });
});
