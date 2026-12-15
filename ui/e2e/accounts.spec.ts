import { expect, test } from '@playwright/test';

test('the accounts, with one that was just added', async ({ page }) => {
  await page.goto('/?folder=/home/beispiel/.claude-arbeit');

  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('button', { name: 'Accounts', exact: true }).click();
  await page.getByLabel('Name des neuen Accounts').fill('arbeit');
  await page.getByRole('button', { name: 'Ordner wählen und hinzufügen' }).click();

  await expect(page.getByText('/home/beispiel/.claude-arbeit')).toBeVisible();
  await expect(page).toHaveScreenshot('accounts.png');
});

test('a new session asks for the account once there is more than one', async ({ page }) => {
  await page.goto('/?folder=/home/beispiel/.claude-arbeit');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('button', { name: 'Accounts', exact: true }).click();
  await page.getByLabel('Name des neuen Accounts').fill('arbeit');
  await page.getByRole('button', { name: 'Ordner wählen und hinzufügen' }).click();
  await expect(page.getByText('/home/beispiel/.claude-arbeit')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Aktionen für claude-code-tower' }).click();
  await page.getByRole('menuitem', { name: 'Neue Session: claude-code-tower' }).click();

  await expect(page.getByLabel('Account')).toBeVisible();
  await expect(page).toHaveScreenshot('new-session-accounts.png');
});
