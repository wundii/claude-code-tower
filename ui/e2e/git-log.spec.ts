import { expect, test, type Page } from '@playwright/test';

const PROJECT = 'claude-code-tower';

/** Opens the log of the first project from the branch in its overview. */
async function openLog(page: Page) {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page
    .getByRole('button', { name: `Git-Log von ${PROJECT} öffnen` })
    .first()
    .click();
  await expect(page.getByRole('region', { name: 'Git-Log' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Projektübersicht zeigt/ })).toBeInViewport();
}

test('the Git log shows branches, the graph and the checked out commit', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openLog(page);

  await expect(page).toHaveScreenshot('git-log.png');
});

test('the Git log narrows its history and shows the filters as chips', async ({ page }) => {
  await openLog(page);

  await page.getByRole('button', { name: 'Autor' }).click();
  await page.getByLabel('Grace Muster').check();
  await expect(page.getByRole('option')).toHaveCount(9);
  await expect(page).toHaveScreenshot('git-log-filters.png');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Git-Log' })).toBeVisible();
});

test('the Git log shows how a file differs in a commit', async ({ page }) => {
  await openLog(page);

  await page.getByRole('button', { name: /project\.rs/ }).click();
  await expect(page.getByText('changes.truncate(count);')).toBeVisible();
  await expect(page).toHaveScreenshot('git-log-diff.png');

  await page.getByRole('button', { name: 'Nebeneinander' }).click();
  await expect(page).toHaveScreenshot('git-log-diff-split.png');

  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Git-Log' })).toBeHidden();
});

test('a file of the Git log opens in the editor and leads back', async ({ page }) => {
  await openLog(page);
  await page.getByRole('button', { name: /project\.rs/ }).click();
  await page.getByRole('button', { name: 'Öffnen', exact: true }).click();

  await expect(page.locator('.cm-content')).toBeFocused();
  await expect(page).toHaveScreenshot('git-log-editor.png');

  await page.keyboard.press('Escape');
  await expect(page.locator('.cm-content')).toBeHidden();
  await expect(page.getByText('changes.truncate(count);')).toBeVisible();
});

test('the menu of a branch', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openLog(page);

  await page.getByRole('button', { name: /^main – ausgecheckt/ }).hover();
  await page.getByRole('button', { name: 'Menü von main', exact: true }).click();
  await expect(page.getByRole('menuitem')).toHaveText([
    'Auschecken',
    'Pull',
    'Push',
    'Als Favorit markieren',
    'Commit-ID kopieren',
    'Namen kopieren',
  ]);
  await expect(page).toHaveScreenshot('git-log-branch-menu.png');
});

test('a branch of the remote is checked out as a local one', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openLog(page);

  await page.getByRole('button', { name: /^origin\/fix\/search/ }).hover();
  await page.getByRole('button', { name: 'Menü von origin/fix/search', exact: true }).click();
  await page.getByRole('menuitem', { name: 'origin/fix/search auschecken' }).click();
  // A session of the example works in the project: its files change under it, so it asks.
  const asking = page.getByRole('alertdialog', {
    name: 'Claude arbeitet gerade in diesem Projekt. Trotzdem auschecken?',
  });
  await asking.getByRole('button', { name: 'Auschecken' }).click();

  await expect(
    page.getByText('fix/search ist neu angelegt und ausgecheckt, folgt origin/fix/search'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^fix\/search – ausgecheckt/ })).toBeVisible();
});

test('a push shows first what goes out', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openLog(page);

  await page.getByRole('button', { name: /^main – ausgecheckt/ }).hover();
  await page.getByRole('button', { name: 'main pushen' }).click();
  const dialog = page.getByRole('dialog', { name: 'main pushen' });
  // The newest commit is picked at once; a click on a file shows how it differs.
  const commit = dialog.getByRole('region', { name: /^Projektübersicht zeigt/ });
  await commit.getByRole('button', { name: /project\.rs/ }).click();
  const file = dialog.getByRole('region', { name: /project\.rs$/ });
  await expect(file.locator('.change').first()).toBeVisible();
  await expect(page).toHaveScreenshot('git-log-push.png');

  // Escape closes the dialog and leaves the log open.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('region', { name: 'Git-Log' })).toBeVisible();
});

test('favorite branches stand on top, also after a restart', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openLog(page);
  const tree = page.getByRole('navigation', { name: 'Branches und Tags' });
  for (const name of ['main', 'origin/fix/search']) {
    const star = tree.getByRole('button', { name: `Als Favorit markieren: ${name}`, exact: true });
    await star.hover();
    await star.click();
  }

  await page.reload();
  await openLog(page);
  await expect(tree.getByText('Favoriten')).toBeVisible();
  await expect(page).toHaveScreenshot('git-log-favorites.png');
});
