import { expect, test, type Page } from '@playwright/test';

async function openProject(page: Page) {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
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

test('the search dragged wider, with the preview on the right, also after a restart', async ({
  page,
}) => {
  await openProject(page);
  await page.keyboard.press('Control+f');
  const dialog = page.getByRole('dialog', { name: 'Im Projekt suchen' });
  await page.keyboard.type('us');
  await expect(dialog.getByText('How much of a limit is used.')).toBeVisible();

  await dialog.getByRole('button', { name: 'Vorschau rechts' }).click();
  const edge = (await dialog.boundingBox())!;
  await page.mouse.move(edge.x, 300);
  await page.mouse.down();
  await page.mouse.move(200, 300);
  await page.mouse.up();
  const line = (await dialog.getByRole('button', { name: /^Aufteilung/ }).boundingBox())!;
  await page.mouse.move(line.x + 4, 300);
  await page.mouse.down();
  await page.mouse.move(line.x - 60, 300);
  await page.mouse.up();

  // The mouse leaves the keyboard in the field.
  await expect(dialog.getByRole('searchbox')).toBeFocused();
  expect((await dialog.boundingBox())!.width).toBeCloseTo(1180 - 200, -1);
  await expect(page).toHaveScreenshot('project-search-right.png');

  await openProject(page);
  await page.keyboard.press('Control+f');
  expect((await dialog.boundingBox())!.width).toBeCloseTo(1180 - 200, -1);
  await dialog.getByRole('button', { name: 'Ganzes Fenster' }).click();
  expect((await dialog.boundingBox())!.width).toBe(1180);
});

test('a wide table of a document stays inside the window', async ({ page }) => {
  const files = await openProject(page);
  await files.getByRole('button', { name: 'docs', exact: true }).click();
  await files.getByRole('button', { name: /^befehle\.md/ }).click();

  const table = files.getByRole('table');
  await expect(table).toBeVisible();

  const scroller = await table.locator('..').boundingBox();
  const view = page.viewportSize();
  expect(scroller!.x + scroller!.width).toBeLessThanOrEqual(view!.width);
});

test('a sound among many of its folder plays, and the list keeps it in sight', async ({ page }) => {
  // The example has no sounds: a file of the tree becomes one, in a folder with many others.
  await page.route('**/example-project-files.json*', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replaceAll('befehle.md', 'viele.wav');
    await route.fulfill({ response, body });
  });
  const files = await openProject(page);
  await files.getByRole('button', { name: 'docs', exact: true }).click();
  await files.getByRole('button', { name: /^viele\.wav/ }).click();

  const player = files.getByRole('group', { name: 'viele.wav' });
  await expect(player.getByText('0:00 / 0:02')).toBeVisible();
  await expect(player.getByRole('button', { name: /viele\.wav/ })).toBeInViewport();

  await player.getByRole('button', { name: /klang-29\.wav/ }).click();
  const other = files.getByRole('group', { name: 'klang-29.wav' });
  await expect(other.getByRole('button', { name: 'Anhalten' })).toBeVisible();
  await expect(files.locator('.view-bar')).toContainText('klang-29.wav');
});
