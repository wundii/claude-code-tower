import { expect, test, type Page } from '@playwright/test';

/** Opens the session whose turn is over and has Claude start a workflow. */
async function startWorkflow(page: Page, message: string) {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill(message);
  await field.press('Enter');
}

test('a running workflow shows its agents by phase below its line', async ({ page }) => {
  await startWorkflow(page, 'Prüf die Specs mit einem Workflow');

  const panel = page.locator('.workflow.conversation');
  await expect(panel.getByText('5 von 7 fertig')).toBeVisible();
  await expect(panel.getByText('Phase 2 · Abgleichen')).toBeVisible();
  await panel.scrollIntoViewIfNeeded();
  await expect(page).toHaveScreenshot('workflow-running.png');
});

test('a workflow that is over is folded to its line, and unfolds again', async ({ page }) => {
  await startWorkflow(page, 'Zeig den fertigen Workflow');

  const panel = page.locator('.workflow.conversation');
  await expect(panel.getByText('7 von 7 fertig')).toBeVisible();
  await expect(panel.getByText('Phase 1 · Prüfen')).toHaveCount(0);
  await expect(page).toHaveScreenshot('workflow-finished.png');

  await panel.getByRole('button', { name: 'Agenten zeigen' }).click();
  await expect(panel.getByText('Phase 1 · Prüfen')).toBeVisible();
});

test('an agent of a workflow unfolds its steps in the commands', async ({ page }) => {
  await startWorkflow(page, 'Prüf die Specs mit einem Workflow');

  await page.locator('.workflow.conversation').getByText('Berichte abgleichen').click();

  const commands = page.getByRole('region', { name: 'Befehle' });
  await expect(commands.getByRole('button', { name: 'Workflow stoppen' })).toBeVisible();
  await expect(
    commands.getByText('Drei Anforderungen sind umgesetzt, eine fehlt noch.'),
  ).toBeVisible();
  await expect(page).toHaveScreenshot('workflow-commands.png');
});

test('subagents started together stand as one panel', async ({ page }) => {
  await startWorkflow(page, 'Lass drei Agenten suchen');

  const panel = page.locator('.workflow.conversation');
  await expect(panel.getByText('2 von 3 fertig')).toBeVisible();
  await expect(panel.getByText('Texte ohne Übersetzung suchen')).toBeVisible();
  await panel.scrollIntoViewIfNeeded();
  await expect(page).toHaveScreenshot('agents-together.png');
});
