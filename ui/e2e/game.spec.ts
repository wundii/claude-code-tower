import { expect, test, type Page } from '@playwright/test';

// The game (spec 0050) paints into a canvas, which the other tests do not have.

async function openGame(page: Page) {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('/tower:game');
  await field.press('Enter');
  return page.getByRole('dialog', { name: 'Fundboot' });
}

/** How many different colours the picture has: a blank one has one. */
const colours = (page: Page) =>
  page
    .getByLabel('Fundboot')
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      return new Set(new Uint32Array(pixels.buffer)).size;
    });

test('the game opens from the conversation, plays and closes', async ({ page }) => {
  const complaints: string[] = [];
  page.on('console', (message) => {
    // Without a graphics card Chromium remarks that reading the painted fog back takes time.
    if (message.text().includes('GPU stall due to ReadPixels')) return;
    if (['error', 'warning'].includes(message.type())) complaints.push(message.text());
  });
  page.on('pageerror', (error) => complaints.push(error.message));

  const dialog = await openGame(page);
  await expect(dialog.locator('canvas')).toBeVisible();
  await expect.poll(() => colours(page)).toBeGreaterThan(100);

  // The first key ends the opening scene, then the user chooses a boat or is at the jetty.
  const said = dialog.getByRole('status');
  await page.keyboard.press('Space');
  await expect(said).not.toBeEmpty();
  await page.keyboard.press('h');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('textbox', { name: 'Nachricht an Claude …' })).toHaveValue('');
  expect(complaints).toEqual([]);
});
