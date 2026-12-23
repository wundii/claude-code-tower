import { expect, test } from '@playwright/test';

test('the files of a session, with the diff of a changed one', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });
  await files.getByRole('button', { name: /^README\.md/ }).click();

  await expect(files.getByText('Auf dem Host ist nur Docker nötig.')).toBeVisible();
  await expect(page).toHaveScreenshot('session-files.png');
});

test('a changed Markdown file read as a document instead of its diff', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });
  await files.getByRole('button', { name: /^befehle\.md/ }).click();

  await files.getByRole('radio', { name: 'Inhalt' }).click();

  await expect(files.getByRole('heading', { name: 'Befehle' })).toBeVisible();
  await expect(page).toHaveScreenshot('session-files-content.png');
});

test('a file of the session opens in the editor over its view', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });
  await files.getByRole('button', { name: /^README\.md/ }).click();
  await files.getByRole('button', { name: 'Öffnen', exact: true }).click();

  await expect(page.locator('.cm-content')).toBeFocused();
  await expect(page).toHaveScreenshot('session-files-editor.png');

  await page.keyboard.press('Escape');
  await expect(page.locator('.cm-content')).toBeHidden();
  await expect(files.getByRole('button', { name: 'Öffnen', exact: true })).toBeVisible();
});

test('everything the branch changed, also what is committed', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });

  await files.getByRole('button', { name: /^Branch ab main/ }).click();
  await files.getByRole('button', { name: /^Makefile/ }).click();

  await expect(files.getByText('# Zeigt alle Befehle.')).toBeVisible();
  await expect(page).toHaveScreenshot('session-files-branch.png');
});

test('a file without a diff shows what the session wrote to it', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });
  await files.getByRole('button', { name: /^Geändert/ }).click();
  await files.getByRole('button', { name: /^docker-compose\.yml/ }).click();

  await expect(files.getByText('Was die Session an der Datei geändert hat')).toBeVisible();
  await expect(page).toHaveScreenshot('session-files-edits.png');
});

test('discarding a change asks first and names the file', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });
  await files.getByRole('button', { name: /^notizen\.txt/ }).click();

  await files.getByRole('button', { name: 'Änderung verwerfen' }).click();

  await expect(page.getByRole('alertdialog')).toContainText('notizen.txt');
  await expect(page).toHaveScreenshot('session-files-discard.png');
});
