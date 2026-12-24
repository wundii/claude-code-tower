import { expect, test, type Page } from '@playwright/test';

// The pictures of the README: each one sets a scene with the example data and takes it.
// They land in assets/readme/.

// The example data names Tower's own projects. The pictures show names anyone could have.
const PROJECT_NAMES: Record<string, string> = {
  'claude-code-tower': 'wetterstation',
  'fb-dashboard': 'kundenportal',
  'altes-experiment': 'rezeptbuch',
};

/** Writes the other project names into what the page shows right now. */
async function renameProjects(page: Page) {
  await page.evaluate((names) => {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode;
      let text = node.nodeValue ?? '';
      for (const [from, to] of Object.entries(names)) text = text.replaceAll(from, to);
      if (text !== node.nodeValue) node.nodeValue = text;
    }
  }, PROJECT_NAMES);
}

async function take(page: Page, name: string) {
  await renameProjects(page);
  await page.screenshot({
    path: `assets/readme/${name}.png`,
    animations: 'disabled',
    caret: 'hide',
  });
}

test('a session where it is the user’s turn', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('button', { name: /Welche Befehle hat das Makefile/ })
    .first()
    .click();
  await expect(page.getByText('make help', { exact: true }).first()).toBeVisible();

  await take(page, 'session');
});

test('a question of Claude with options', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('button', { name: /Richte das Linting ein/ })
    .first()
    .click();
  await page.getByRole('button', { name: /ESLint/ }).click();
  await page.getByRole('checkbox', { name: /In der CI/ }).click();
  await expect(page.getByRole('button', { name: 'Antworten' })).toBeEnabled();

  await take(page, 'question');
});

test('the files of a session with the diff of one', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });
  await files.getByRole('button', { name: /^README\.md/ }).click();
  await expect(files.getByText('Auf dem Host ist nur Docker nötig.')).toBeVisible();

  await take(page, 'files');
});

test('the timeline of all projects', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Menü' }).click();
  await page.getByRole('menuitem', { name: 'Timeline aller Projekte' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  await take(page, 'timeline');
});

test('the pictures Claude read and changed', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Zeig mir die Bilder');
  await field.press('Enter');
  await expect(page.getByText('Das Bild gibt es nicht mehr.')).toBeVisible();

  // From the message on: the pictures that were read, and the one that was changed.
  await page
    .locator('.entry.user')
    .last()
    .evaluate((message) => message.scrollIntoView({ block: 'start' }));
  await expect(page.locator('.call img')).toHaveCount(4);

  await take(page, 'pictures');
});

test('dictating a message', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('textbox', { name: 'Nachricht an Claude …' }).focus();
  await page.clock.install();
  await page.keyboard.down('Control');
  await page.keyboard.down('Space');
  await expect(page.getByText('Ich höre zu')).toBeVisible();
  await page.clock.runFor(4000);

  await take(page, 'dictation');
});

test('a PDF with the files that lie in it', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Prüf die Rechnung');
  await field.press('Enter');
  await page.getByRole('button', { name: 'factur-x.xml' }).click();

  const viewer = page.getByRole('region', { name: /rechnung-2026-0815\.pdf/ });
  await viewer.getByRole('button', { name: 'Ganze Seite' }).click();
  await expect(viewer.locator('.stage canvas').first()).toBeVisible();
  await expect(viewer.locator('nav canvas')).toHaveCount(2);

  await take(page, 'pdf');
});

test('the Git log of a project', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Git-Log von claude-code-tower öffnen' }).first().click();
  await expect(page.getByRole('region', { name: 'Git-Log' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Projektübersicht zeigt/ })).toBeInViewport();

  await take(page, 'git-log');
});
