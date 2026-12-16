import { expect, test, type Page } from '@playwright/test';

async function openProject(page: Page) {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').click();
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });
  await files.getByRole('button', { name: 'Projekt', exact: true }).click();

  return files;
}

test('all files of the project, with what one of them holds', async ({ page }) => {
  const files = await openProject(page);

  await files.getByRole('button', { name: 'docs', exact: true }).click();
  await files.getByRole('button', { name: /^befehle\.md/ }).click();

  await expect(files.getByRole('heading', { name: 'Befehle' })).toBeVisible();
  await expect(page).toHaveScreenshot('project-files.png');
});

test('the search for a file by its name', async ({ page }) => {
  await openProject(page);
  await page.keyboard.press('Control+f');

  const dialog = page.getByRole('dialog', { name: 'Im Projekt suchen' });
  await page.keyboard.type('us');

  await expect(dialog.getByText('How much of a limit is used.')).toBeVisible();
  await expect(page).toHaveScreenshot('project-search-name.png');
});

test('the search for a text, and its hit in the tree', async ({ page }) => {
  const files = await openProject(page);
  await page.keyboard.press('Control+f');
  const dialog = page.getByRole('dialog', { name: 'Im Projekt suchen' });
  await page.keyboard.press('Tab');
  await page.keyboard.type('limit');
  await expect(dialog.getByRole('status')).toContainText('Treffer in');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');

  await expect(dialog.getByRole('region', { name: 'Vorschau' })).toContainText('limits.rs');
  await expect(page).toHaveScreenshot('project-search-text.png');

  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(files.locator('.marked')).toBeVisible();
  await expect(page).toHaveScreenshot('project-search-opened.png');
});
