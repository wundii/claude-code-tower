import { expect, test } from '@playwright/test';

test('the sign-ins at GitLab and GitHub, with a token asked for', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('button', { name: 'Merge Requests', exact: true }).click();
  await expect(page.getByText('gitlab.beispiel.de · GitLab')).toBeVisible();
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();

  await expect(page.getByLabel('Token einfügen')).toBeVisible();
  await expect(page).toHaveScreenshot('merge-requests-sign-in.png');
});

test('the merge requests of a project, those waiting for the user first', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByRole('button', { name: /^Merge Requests von claude-code-tower/ }).click();
  await expect(page.getByRole('region', { name: 'Merge Requests' })).toBeVisible();
  await expect(page.getByText('FB-1234: Rechnungen als PDF exportieren')).toBeVisible();

  await expect(page).toHaveScreenshot('merge-requests.png');
});

test('the merge requests searched for a word', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByRole('button', { name: /^Merge Requests von claude-code-tower/ }).click();
  await page.getByRole('searchbox', { name: 'Nummer, Titel, Branch, Autor, Ticket' }).fill('fb-11');
  await expect(page.getByText('FB-1234: Rechnungen als PDF exportieren')).toBeHidden();

  await expect(page).toHaveScreenshot('merge-requests-search.png');
});

test('the review of a merge request: overview', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: /^Merge Requests von claude-code-tower/ }).click();

  await page.getByText('FB-1234: Rechnungen als PDF exportieren').click();
  await expect(page.getByText('Rechnungen lassen sich jetzt als PDF herunterladen.')).toBeVisible();

  await expect(page).toHaveScreenshot('merge-request-overview.png');
});

test('approving a merge request', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: /^Merge Requests von claude-code-tower/ }).click();
  await page.getByText('FB-1234: Rechnungen als PDF exportieren').click();

  await page.getByRole('button', { name: 'Approve …' }).click();
  const dialog = page.getByRole('dialog', { name: '!482 approven' });
  await dialog.getByRole('textbox').fill('Sieht gut aus, danke für die Tests mit Umlauten.');

  await expect(dialog.getByRole('checkbox', { name: /Entwurf mit abschicken/ })).toBeChecked();
  await expect(page).toHaveScreenshot('merge-request-approve.png');
});

test('a comment at lines of a merge request', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: /^Merge Requests von claude-code-tower/ }).click();
  await page.getByText('FB-1234: Rechnungen als PDF exportieren').click();
  await page.getByRole('button', { name: /^Änderungen/ }).click();
  await page.getByRole('button', { name: /^render\.rs/ }).click();
  await page.getByRole('radio', { name: 'Untereinander' }).click();

  // Dragging over the numbers picks the lines from 6 to 7.
  await page.getByRole('button', { name: 'Zeile 6 kommentieren' }).hover();
  await page.mouse.down();
  await page.getByRole('button', { name: 'Zeile 7 kommentieren' }).hover();
  await page.mouse.up();
  await page
    .getByRole('textbox', { name: 'Kommentar' })
    .fill('Gibt `render` hier noch etwas zurück?');
  await page.getByRole('button', { name: 'Vorschlag' }).click();

  await expect(page).toHaveScreenshot('merge-request-comment.png');
});

test('emoji in the comment of a merge request', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: /^Merge Requests von claude-code-tower/ }).click();
  await page.getByText('FB-1234: Rechnungen als PDF exportieren').click();
  await page.getByRole('button', { name: 'Kommentar schreiben' }).click();

  const field = page.getByRole('textbox', { name: 'Kommentar' });
  await field.fill('Danke für die Tests :ro');
  await field.press('Enter');
  await expect(field).toHaveValue('Danke für die Tests 🚀');

  await page.getByRole('button', { name: 'Emoji einfügen' }).click();
  await page.getByRole('searchbox', { name: 'Emoji suchen' }).fill('herz');

  await expect(page).toHaveScreenshot('merge-request-emoji.png');
});

for (const [way, name] of [
  ['Nebeneinander', 'merge-request-diff-split.png'],
  ['Untereinander', 'merge-request-diff-unified.png'],
] as const) {
  test(`the changes of a merge request, ${way}`, async ({ page }) => {
    await page.goto('/');
    await page.getByText('Welche Befehle hat das Makefile?').first().click();
    await page.getByRole('button', { name: /^Merge Requests von claude-code-tower/ }).click();
    await page.getByText('FB-1234: Rechnungen als PDF exportieren').click();

    await page.getByRole('button', { name: /^Änderungen/ }).click();
    await page.getByRole('button', { name: /^render\.rs/ }).click();
    await page.getByRole('radio', { name: way }).click();
    await expect(page.getByText('20 unveränderte Zeilen')).toBeVisible();

    await expect(page).toHaveScreenshot(name);
  });
}

test('a merge request in the Git log, with its card and review over the log', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Git-Log von claude-code-tower öffnen' }).first().click();
  const log = page.getByRole('region', { name: 'Git-Log' });
  await expect(log).toBeVisible();

  await log.getByRole('option').filter({ hasText: '!482' }).first().click();
  await expect(page.getByRole('group', { name: 'Merge Request !482' })).toBeVisible();
  // The history may have scrolled the picked commit into sight; the picture starts at the top.
  await log.getByRole('listbox').evaluate((history) => (history.scrollTop = 0));
  await expect(page).toHaveScreenshot('merge-request-in-git-log.png');

  await page.getByRole('button', { name: 'Review öffnen' }).click();
  await expect(page.getByText('Rechnungen lassen sich jetzt als PDF herunterladen.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Rechnungen lassen sich jetzt als PDF herunterladen.')).toBeHidden();
  await expect(log).toBeVisible();
});
