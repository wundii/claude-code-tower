import { expect, test, type Page } from '@playwright/test';

async function openSources(page: Page) {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Quellen' }).click();

  return page.getByRole('region', { name: 'Quellen' });
}

test('what a session searched, fetched and downloaded, with a search', async ({ page }) => {
  const sources = await openSources(page);

  await expect(sources.getByRole('button', { name: 'Preisliste 2026 (PDF)' })).toBeVisible();
  await expect(page).toHaveScreenshot('session-sources-search.png');
});

test('a fetched page with its address and answer', async ({ page }) => {
  const sources = await openSources(page);

  await sources.getByRole('button', { name: /^Was das Wochenlimit bedeutet.*Subagent/ }).click();

  await expect(sources.getByText('HTTP 403 Forbidden')).toBeVisible();
  await expect(page).toHaveScreenshot('session-sources-page.png');
});

test('a file with where it came from and how it begins', async ({ page }) => {
  const sources = await openSources(page);

  await sources.getByRole('button', { name: /^preise-2026\.txt.*pdftotext/ }).click();

  await expect(sources.getByText('Anfang der Datei')).toBeVisible();
  await expect(page).toHaveScreenshot('session-sources-file.png');
});
