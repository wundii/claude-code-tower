import { expect, test } from '@playwright/test';

test('the search in a conversation, with the current hit marked', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('button', { name: /^Welche Befehle hat das Makefile/ })
    .first()
    .click();
  await expect(page.getByText('make help', { exact: true }).first()).toBeVisible();

  await page.keyboard.press('Control+f');
  await page.getByLabel('Unterhaltung durchsuchen …').fill('make');
  // The bar takes a line from the conversation: the last hit is the first one in sight.
  await expect(page.getByRole('search').getByRole('status')).toHaveText('4 von 4');
  await page.keyboard.press('Enter');

  await expect(page.getByRole('search').getByRole('status')).toHaveText('1 von 4');
  await expect(page).toHaveScreenshot('search-session.png');
});

test('the search over all sessions, with hits in two sessions', async ({ page }) => {
  await page.goto('/');

  // The window stands before a key is pressed.
  await expect(page.getByRole('heading', { name: 'Wohin soll es gehen?' })).toBeVisible();
  await page.keyboard.press('Control+Shift+F');
  await page.getByLabel('Alle Sessions durchsuchen …').fill('limit');

  await expect(page.getByRole('region', { name: 'Limits der Accounts anzeigen' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Treffer: 7 · Sessions: 2');
  await expect(page).toHaveScreenshot('search-all.png');
});
