import { expect, test } from '@playwright/test';

test('the files of a session, with the diff of a changed one', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').click();

  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Dateien von Welche Befehle hat das Makefile?' });
  await dialog.getByRole('button', { name: /README\.md/ }).click();

  await expect(dialog.getByText('Auf dem Host ist nur Docker nötig.')).toBeVisible();
  await expect(page).toHaveScreenshot('session-files.png');
});

test('discarding a change asks first and names the file', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').click();
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Dateien von Welche Befehle hat das Makefile?' });
  await dialog.getByRole('button', { name: /notizen\.txt/ }).click();

  await dialog.getByRole('button', { name: 'Änderung verwerfen' }).click();

  await expect(page.getByRole('alertdialog')).toContainText('notizen.txt');
  await expect(page).toHaveScreenshot('session-files-discard.png');
});
