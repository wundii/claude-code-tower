import { expect, test } from '@playwright/test';

test('a worktree the session made shows its changed files below the call', async ({ page }) => {
  // The card says when the worktree was read last.
  await page.clock.setFixedTime(new Date('2026-12-17T17:06:00'));
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Korrigier die Stellen in einem Worktree');
  await field.press('Enter');

  const card = page.getByRole('region', { name: 'Worktree' });
  await expect(card.getByText('Stand von 17:06')).toBeVisible();
  await expect(
    card.getByRole('button', { name: 'docs/knowledge-base/100-xrechnung-4.0.md' }),
  ).toBeVisible();
  // Its foot with the time of the reading in sight.
  // The user turns the wheel up: only that lets the view leave the end of the conversation.
  await page.locator('.conversation').dispatchEvent('wheel', { deltaY: -100 });
  await card.evaluate((shown) => shown.scrollIntoView({ block: 'end' }));
  await expect(page).toHaveScreenshot('worktree-card.png');
});
