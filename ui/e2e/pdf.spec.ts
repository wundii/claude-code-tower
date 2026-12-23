import { expect, test, type Page } from '@playwright/test';

/** Has Claude read the example's PDF in the conversation. */
async function readPdf(page: Page) {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('textbox', { name: /Nachricht/ }).fill('Prüf die Rechnung');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/2 Seiten · A4/)).toBeVisible();
  await expect(page.locator('.card canvas')).toHaveCount(2);
}

test('a PDF Claude read stands below its line', async ({ page }) => {
  await readPdf(page);

  await expect(page).toHaveScreenshot('pdf-card.png');
});

test('the PDF viewer with its pages and the files in the PDF', async ({ page }) => {
  await readPdf(page);
  await page.getByRole('button', { name: 'leistungsnachweis.pdf' }).click();

  const viewer = page.getByRole('region', { name: /rechnung-2026-0815\.pdf/ });
  await expect(viewer.locator('.stage canvas').first()).toBeVisible();
  await expect(viewer.locator('nav canvas')).toHaveCount(2);
  await expect(page).toHaveScreenshot('pdf-viewer.png');

  // The words lie where they are drawn, so they can be marked.
  await expect(viewer.getByText('Rechnung 2026-0815')).toBeAttached();
  await expect(viewer.getByRole('link', { name: 'https://www.example.org/' })).toBeVisible();

  await viewer.getByRole('button', { name: 'Ganze Seite' }).click();
  await page.keyboard.press('PageDown');
  await expect(viewer.getByText('Seite 2 / 2')).toBeVisible();
  await expect(viewer.getByText('Bedingungen')).toBeInViewport();
  await expect(viewer.locator('.stage canvas')).toHaveCount(2);
  await expect(page).toHaveScreenshot('pdf-viewer-page.png');
});

test('a file that lies in the PDF', async ({ page }) => {
  await readPdf(page);
  await page.getByRole('button', { name: 'factur-x.xml' }).click();
  const files = page.getByRole('complementary', { name: 'Eingebettete Dateien' });
  await files.getByRole('button', { name: 'Ansehen' }).first().click();

  await expect(page.getByText('aus rechnung-2026-0815.pdf, nur lesen')).toBeVisible();
  await expect(page).toHaveScreenshot('pdf-file.png');

  await page.keyboard.press('Escape');
  await expect(page.getByText('Seite 1 / 2')).toBeVisible();
});
