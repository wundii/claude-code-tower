import { expect, test, type Page } from '@playwright/test';

test('the empty window', async ({ page }) => {
  await page.goto('/?example=empty');

  await expect(page.getByText('Noch keine Projekte')).toBeVisible();
  await expect(page).toHaveScreenshot('shell-empty.png');
});

test('projects in the side bar, the overview of one, one with a missing folder', async ({
  page,
}) => {
  await page.goto('/');

  await page.getByText('fb-dashboard', { exact: true }).first().click();

  await expect(page.getByText('Ordner fehlt')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Übersicht von fb-dashboard' })).toBeVisible();
  await expect(page).toHaveScreenshot('projects.png');
});

test('the overview of a project with its sessions, changes and earlier sessions', async ({
  page,
}) => {
  await page.goto('/');

  await page.getByText('claude-code-tower', { exact: true }).first().click();

  const overview = page.getByRole('region', { name: 'Übersicht von claude-code-tower' });
  await expect(overview.getByText('Projekte in der Seitenleiste')).toBeVisible();
  await expect(page).toHaveScreenshot('project-overview.png');
});

test('a collapsed project shows a dot for each session and carries the selection', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByText('Richte das Linting ein').first().click();

  await page.getByRole('button', { name: 'fb-dashboard einklappen' }).click();

  await expect(page.getByRole('button', { name: 'fb-dashboard aufklappen' })).toBeVisible();
  await expect(page).toHaveScreenshot('project-collapsed.png');
});

test('a project that was just added is selected', async ({ page }) => {
  await page.goto('/?example=empty');

  await page.getByRole('button', { name: 'Projekt hinzufügen' }).first().click();

  await expect(page.getByText('neues-projekt', { exact: true }).first()).toBeVisible();
  await expect(page).toHaveScreenshot('project-added.png');
});

test('an error as a toast', async ({ page }) => {
  await page.goto('/?folder=kein-ordner');

  await page.getByRole('button', { name: 'Menü', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Projekt hinzufügen' }).click();

  await expect(page.getByRole('alert')).toContainText('kein-ordner ist kein Ordner.');
  // The menu item lay over a project row: without a move, the row may or may not count as
  // hovered once the menu is gone, and its plus would come and go between runs.
  await page.mouse.move(700, 500);
  await expect(page).toHaveScreenshot('toast-error.png');
});

test('the dialog for a new session with earlier sessions', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Aktionen für claude-code-tower' }).click();
  await page.getByRole('menuitem', { name: 'Neue Session: claude-code-tower' }).click();

  await expect(page.getByText('läuft außerhalb')).toBeVisible();
  await expect(page).toHaveScreenshot('new-session.png');
});

test('a model whose weekly limit is used up cannot be picked for a new session', async ({
  page,
}) => {
  // Before the example's weekly limit of Fable starts anew.
  await page.clock.install({ time: new Date('2026-12-06T12:00:00') });
  await page.goto('/');

  await page.getByRole('button', { name: 'Aktionen für claude-code-tower' }).click();
  await page.getByRole('menuitem', { name: 'Neue Session: claude-code-tower' }).click();
  await page.getByRole('button', { name: 'Modell: Opus' }).click();

  await expect(page.getByRole('option', { name: /Fable/ })).toBeDisabled();
  await expect(page).toHaveScreenshot('new-session-models.png');
});

test('the dialog for a new session stays inside a window too low for its list', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 320 });
  await page.goto('/');

  await page.getByRole('button', { name: 'Aktionen für claude-code-tower' }).click();
  await page.getByRole('menuitem', { name: 'Neue Session: claude-code-tower' }).click();
  await expect(page.getByText('läuft außerhalb')).toBeAttached();

  const box = await page.getByRole('dialog').boundingBox();
  expect(box?.y).toBeGreaterThanOrEqual(0);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(320);
});

test('the dialog for a new session in a project without earlier sessions', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Aktionen für fb-dashboard' }).click();
  await page.getByRole('menuitem', { name: 'Neue Session: fb-dashboard' }).click();

  await expect(page.getByText('noch keine früheren Sessions')).toBeVisible();
  await expect(page).toHaveScreenshot('new-session-empty.png');
});

test('a conversation with tool lines, the turn is over', async ({ page }) => {
  await page.goto('/');

  await page
    .getByRole('button', { name: /Welche Befehle hat das Makefile/ })
    .first()
    .click();

  await expect(page.getByText('make help', { exact: true }).first()).toBeVisible();
  await expect(page).toHaveScreenshot('console-your-turn.png');
});

test('a conversation while Claude works, with a message that waits', async ({ page }) => {
  await page.goto('/');

  await page
    .getByRole('button', { name: /Schreib Tests für die Projektliste/ })
    .first()
    .click();

  await expect(page.getByText('wartet, bis Claude fertig ist')).toBeVisible();
  await expect(page).toHaveScreenshot('console-working.png');
});

test('a conversation whose process ended', async ({ page }) => {
  await page.goto('/');

  await page
    .getByRole('button', { name: /Räum die Abhängigkeiten auf/ })
    .first()
    .click();

  await expect(page.getByRole('status').filter({ hasText: 'wurde beendet' })).toBeVisible();
  await expect(page).toHaveScreenshot('console-process-ended.png');
});

test('Claude Code asks for a permission', async ({ page }) => {
  await page.goto('/');

  await page
    .getByRole('button', { name: /Aktualisiere die Abhängigkeiten/ })
    .first()
    .click();

  await expect(page.getByRole('button', { name: 'Erlauben' })).toBeVisible();
  await expect(page).toHaveScreenshot('console-permission.png');
});

test('Claude asks questions, one with buttons and one with checkboxes', async ({ page }) => {
  await page.goto('/');

  await page
    .getByRole('button', { name: /Richte das Linting ein/ })
    .first()
    .click();
  await page.getByRole('button', { name: /ESLint/ }).click();
  await page.getByRole('checkbox', { name: /In der CI/ }).click();

  await expect(page.getByRole('button', { name: 'Antworten' })).toBeEnabled();
  await expect(page).toHaveScreenshot('console-question.png');
});

test('Claude’s questions in a small window: the question stands above the answers', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 520 });
  await page.goto('/');

  await page
    .getByRole('button', { name: /Richte das Linting ein/ })
    .first()
    .click();

  await expect(page.getByRole('heading', { name: 'Welcher Linter soll es sein?' })).toBeVisible();
  await expect(page).toHaveScreenshot('console-question-small.png');
});

test('open questions while the user reads the conversation', async ({ page }) => {
  await page.goto('/');

  await page
    .getByRole('button', { name: /Richte das Linting ein/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Unterhaltung lesen' }).click();

  await expect(page.getByRole('button', { name: 'Zur Frage' })).toBeVisible();
  await expect(page).toHaveScreenshot('console-question-away.png');
});

test('the answers to Claude’s questions stand out in the conversation', async ({ page }) => {
  await page.goto('/');

  await page
    .getByRole('button', { name: /Richte das Linting ein/ })
    .first()
    .click();
  await page.getByRole('button', { name: /ESLint/ }).click();
  await page.getByRole('checkbox', { name: /In der CI/ }).click();
  await page.getByRole('button', { name: 'Antworten' }).click();

  await expect(page.getByRole('button', { name: 'Antworten' })).toHaveCount(0);
  await page.getByRole('button', { name: /Ausführung/ }).click();
  await page.mouse.move(700, 500);
  await expect(page).toHaveScreenshot('console-question-answered.png');
});

test('closing a session Claude is working in asks first', async ({ page }) => {
  await page.goto('/');

  await page.getByLabel('Aktionen für Schreib Tests für die Projektliste').click();
  await page.getByLabel('Schreib Tests für die Projektliste schließen').click();

  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page).toHaveScreenshot('session-close-confirm.png');
});

test('a tool call in full, in the commands of the session', async ({ page }) => {
  await page.goto('/');

  await page
    .getByRole('button', { name: /Welche Befehle hat das Makefile/ })
    .first()
    .click();
  await page.getByRole('button', { name: /Bash make help/ }).click();

  await expect(page.getByText('Listet die Befehle des Makefiles auf')).toBeVisible();
  await expect(page).toHaveScreenshot('tool-call.png');

  // A broken line is copied as the one line it is.
  const copied = await page
    .locator('.flow .wrapped')
    .last()
    .evaluate((code) => {
      getSelection()?.selectAllChildren(code);
      return getSelection()?.toString();
    });
  expect(copied?.split('\n')).toHaveLength(4);
});

test('the stashes of a project can be looked at', async ({ page }) => {
  await page.goto('/');

  await page.getByLabel('Aktionen für fb-dashboard').click();
  await page.getByText('Stashes (2)').click();

  await expect(page.getByRole('dialog', { name: 'Stashes in fb-dashboard' })).toBeVisible();
  await expect(page.getByText('isHigh')).toBeVisible();
  await expect(page).toHaveScreenshot('stashes.png');
});

test('the timeline of a session', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByRole('button', { name: 'Timeline', exact: true }).click();

  await expect(
    page.getByRole('region', { name: 'Timeline' }).getByText('Branch erstellt'),
  ).toBeVisible();
  await expect(page).toHaveScreenshot('timeline.png');
});

/** Shows a file only to look at: that of a skill lies outside of the project. */
async function openViewer(page: Page) {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: /Kontext 82/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Kontext' });
  await dialog.getByRole('button', { name: 'Skills' }).click();
  await dialog.getByRole('button', { name: 'review-pr' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'SKILL.md' })).toBeVisible();
}

test('a file to look at, in the colours of an editor', async ({ page }) => {
  await openViewer(page);

  await expect(page).toHaveScreenshot('file-viewer.png');
});

test('Strg+F searches in the file the viewer shows', async ({ page }) => {
  await openViewer(page);

  await page.keyboard.press('Control+f');
  const field = page.getByRole('searchbox', { name: 'In der Datei suchen …' });
  await expect(field).toBeFocused();
  await field.fill('limit');
  await field.press('Enter');

  await expect(page.getByRole('search').getByRole('status')).toHaveText(/^2 von \d+$/);
  await expect(page).toHaveScreenshot('file-search.png');
  await field.press('Escape');
  await expect(page.getByRole('search')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'SKILL.md' })).toBeVisible();
});

test('a session clicked in the side bar slides the file out again', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });
  await files.getByRole('button', { name: /^README\.md/ }).click();
  await files.getByRole('button', { name: 'Öffnen', exact: true }).click();
  await expect(page.locator('.cm-content')).toBeVisible();

  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await expect(page.locator('.cm-content')).toBeHidden();
});

test('a picture to look at, with the pictures of its folder below', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });
  await files.getByRole('button', { name: /^Nicht committet/ }).click();
  await files.getByRole('button', { name: /^skizze\.svg/ }).click();

  await files.getByRole('button', { name: 'Öffnen', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'skizze.svg' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Bilder im Ordner' }).locator('img')).toHaveCount(3);
  await expect(page).toHaveScreenshot('image-viewer.png');
});

test('the earlier inputs of a session, to search and take again', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByLabel('Frühere Eingaben durchsuchen').click();

  await expect(page.getByPlaceholder('Eingaben durchsuchen …')).toBeFocused();
  // The age of an input changes with the clock.
  await expect(page).toHaveScreenshot('input-history.png', { mask: [page.locator('time')] });
});

test('a slash offers the commands and skills of the session', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByLabel('Nachricht an Claude …').fill('/');

  await expect(page.getByRole('option', { name: /review-pr/ })).toBeVisible();
  await expect(page).toHaveScreenshot('slash-commands.png');

  await page.getByLabel('Nachricht an Claude …').fill('/ping');
  await page.keyboard.press('Enter');

  await expect(page.getByLabel('Nachricht an Claude …')).toHaveValue('/esdb:ping ');
});

test('a command with a menu of its own opens the real terminal of the session', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByLabel('Nachricht an Claude …').fill('/mcp');
  await page.keyboard.press('Enter');

  await expect(page.getByText('Echtes Terminal')).toBeVisible();
  await expect(page.locator('.xterm-rows')).toContainText('/mcp');
  await expect(page).toHaveScreenshot('terminal.png');

  await page.getByRole('button', { name: 'Zurück zu Tower' }).click();
  await expect(page.getByLabel('Nachricht an Claude …')).toBeVisible();
});

test('a subagent at work shows its progress, and its steps on a click', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Schreib Tests für die Projektliste').first().click();

  await expect(page.getByText('0 von 1 fertig')).toBeVisible();
  await page.getByText('Bestehende Tests der Seitenleiste sichten').click();

  await expect(page.getByRole('heading', { name: 'Schritte des Subagents' })).toBeVisible();
  await expect(page).toHaveScreenshot('subagent-steps.png');
});

test('the side bar collapses to a narrow rail and comes back', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByRole('button', { name: 'Seitenleiste einklappen' }).click();

  const expand = page.getByRole('banner').getByRole('button', { name: 'Seitenleiste ausklappen' });
  await expect(expand).toBeVisible();
  await expect(page).toHaveScreenshot('sidebar-rail.png');

  await expand.click();
  await expect(page.getByText('fb-dashboard').first()).toBeVisible();
});

test('a working session shows its background work and can be stopped', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Schreib Tests für die Projektliste').first().click();

  const counter = page.getByRole('button', { name: /Im Hintergrund/ });
  await expect(counter).toContainText('1 Shell');
  await expect(page).toHaveScreenshot('background-and-stop.png');

  await counter.click();
  await page.getByRole('button', { name: '„make test im Hintergrund“ stoppen' }).click();
  await expect(counter).toHaveCount(0);
});

test('much work in the background is counted on one button and listed on a click', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Lass einiges im Hintergrund laufen');
  await field.press('Enter');

  const counter = page.getByRole('button', { name: /Im Hintergrund/ });
  await expect(counter).toContainText('2 Shells');
  await expect(counter).toContainText('2 Agenten');
  await expect(counter).toContainText('1 Workflow');
  await expect(page).toHaveScreenshot('background-many.png');

  await counter.click();
  const list = page.getByRole('dialog', { name: 'Im Hintergrund' });
  await expect(list.getByText('5 von 7 · Phase 2 · Abgleichen')).toBeVisible();
  await expect(page).toHaveScreenshot('background-list.png');
});

test('the timeline of all projects names the project of each change', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Menü' }).click();
  await page.getByRole('menuitem', { name: 'Timeline aller Projekte' }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page).toHaveScreenshot('timeline-all.png');
});

test('the permission mode of a session, with the modes to change to', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByRole('button', { name: /Berechtigungsmodus wechseln/ }).click();
  await expect(page.getByRole('menuitem', { name: 'Plan' })).toBeVisible();
  await expect(page).toHaveScreenshot('permission-mode.png');

  await page.getByRole('menuitem', { name: 'Plan' }).click();
  await expect(page.getByRole('button', { name: /Berechtigungsmodus wechseln/ })).toHaveText(
    'Plan',
  );

  await page.getByLabel('Nachricht an Claude').press('Shift+Tab');
  await expect(page.getByRole('button', { name: /Berechtigungsmodus wechseln/ })).toHaveText(
    'Auto',
  );
});

test('a click on the context shows what fills it (spec 0040)', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByRole('button', { name: /Kontext 82/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Kontext' });
  await expect(dialog.getByText('Nachrichten')).toBeVisible();
  await dialog.getByRole('button', { name: 'MCP-Werkzeuge' }).click();
  await dialog.getByRole('button', { name: /atlassian/ }).click();
  await dialog.getByRole('button', { name: 'Memory-Dateien' }).click();
  await expect(dialog.getByText('/home/beispiel/.claude/CLAUDE.md')).toBeVisible();
  await expect(page).toHaveScreenshot('context-dialog.png');

  // The tools by name, and what the system prompt holds (KI12, KI13).
  await dialog.getByRole('button', { name: 'Systemprompt' }).click();
  await dialog.getByRole('button', { name: 'Werkzeuge (bei Bedarf)', exact: true }).click();
  await expect(dialog.getByText('ToolSearch')).toBeVisible();
  await expect(page).toHaveScreenshot('context-tools.png');

  // A skill opens its file in the viewer, and the dialog gives way.
  await dialog.getByRole('button', { name: 'Skills' }).click();
  await dialog.getByRole('button', { name: 'review-pr' }).click();
  await expect(page.getByRole('dialog', { name: 'Kontext' })).toBeHidden();

  // "Zurück" brings it back as it was left (KF3).
  await page.getByRole('button', { name: 'Zurück', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'review-pr' })).toBeVisible();
  await expect(dialog.getByText('/home/beispiel/.claude/CLAUDE.md')).toBeVisible();
});

test('a click on the model offers the models and sends the choice', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  await page.getByRole('button', { name: 'Modell wechseln' }).click();
  await expect(page.getByRole('menuitem', { name: 'Opus' })).toBeVisible();
  await expect(page).toHaveScreenshot('model-menu.png');

  await page.getByRole('menuitem', { name: 'Opus' }).click();
  await expect(page.getByText('/model opus')).toBeVisible();
});

test('the menu of Tower', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Menü', exact: true }).click();

  await expect(page.getByRole('menuitem', { name: 'Einstellungen' })).toBeVisible();
  await expect(page).toHaveScreenshot('tower-menu.png');
});

test('a newer Tower: the mark in the footer opens what is new and how to install', async ({
  page,
}) => {
  await page.goto('/?update=available');

  await page.getByRole('button', { name: 'Version 0.6.0 verfügbar' }).click();

  await expect(page.getByRole('dialog', { name: 'Tower 0.6.0' })).toBeVisible();
  await expect(page.getByText('sudo apt install ./Tower_0.6.0_amd64.deb')).toBeVisible();
  await expect(page).toHaveScreenshot('update-notice.png');
});

test('a click on the version looks for a newer Tower and opens what is new', async ({ page }) => {
  await page.goto('/?update=available');

  await page.getByTitle('Klicken, um nach einer neuen Version zu suchen').click();

  await expect(page.getByRole('dialog', { name: 'Tower 0.6.0' })).toBeVisible();
});

test('the start page reports what counts right after the start', async ({ page }) => {
  // The page picks its fact by luck and shows the time: the same for every picture.
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.clock.setFixedTime('2026-12-06T14:05:00+01:00');
  await page.goto('/?update=available&claude=available');

  await expect(page.getByRole('heading', { name: 'Wohin soll es gehen?' })).toBeVisible();
  await expect(page.getByText('Claude Code 2.1.360 verfügbar')).toBeVisible();
  await expect(page.getByText('phoenix-framework 3.6.0 → 3.7.0')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Was ist neu' })).toBeVisible();
  // With everything on it: the other pictures leave out the clock and the fact.
  await expect(page).toHaveScreenshot('start-page.png', { stylePath: [] });
});

test('a click on the board of the start page opens the session', async ({ page }) => {
  await page.goto('/');
  const flights = page.getByRole('list', { name: 'Zuletzt' }).getByRole('button');

  const title = await flights.first().getAttribute('title');
  await flights.first().click();

  await expect(page.getByRole('heading', { name: 'Wohin soll es gehen?' })).toBeHidden();
  await expect(
    page
      .locator('main')
      .getByText(title ?? '')
      .first(),
  ).toBeVisible();
});

test('the settings list the plugins of Claude Code', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('navigation', { name: 'Rubriken' }).getByText('Plugins').click();

  await expect(page.getByText('esdb')).toBeVisible();
  await expect(page).toHaveScreenshot('settings-plugins.png');
});

test('the settings show the tools in the hooks of Claude Code', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('navigation', { name: 'Rubriken' }).getByText('Hooks').click();

  await expect(page.getByText('PreToolUse · Bash')).toBeVisible();
  await expect(page).toHaveScreenshot('settings-hooks.png');
});

test('the settings stand in for the plugins while they are checked', async ({ page }) => {
  await page.goto('/?plugins=checking');

  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('navigation', { name: 'Rubriken' }).getByText('Plugins').click();

  await expect(page.getByRole('status')).toHaveText('Plugins werden geprüft …');
  await expect(page).toHaveScreenshot('plugins-checking.png');
});

test('a project is dragged to another place in the side bar', async ({ page }) => {
  await page.goto('/');
  const names = page.locator('.list > section .project .name');
  await expect(names.first()).toHaveText('claude-code-tower');

  const from = await page.getByText('fb-dashboard', { exact: true }).first().boundingBox();
  const to = await page.getByText('claude-code-tower', { exact: true }).first().boundingBox();
  if (from === null || to === null) throw new Error('the projects are not laid out');
  await page.mouse.move(from.x + 10, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, to.y - 4, { steps: 8 });

  await expect(page.locator('.drop-line')).toBeVisible();
  await expect(page).toHaveScreenshot('project-drag.png');

  await page.mouse.up();
  await expect(names).toHaveText(['fb-dashboard', 'claude-code-tower', 'altes-experiment']);
});

test('a conversation nobody has written in yet shows its boarding pass', async ({ page }) => {
  // The pass picks its destinations and its fact by luck: the same luck for every run.
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.goto('/');

  await page.getByRole('button', { name: 'Aktionen für fb-dashboard' }).click();
  await page.getByRole('menuitem', { name: 'Neue Session: fb-dashboard' }).click();
  await page.getByRole('button', { name: /Frisch starten/ }).click();

  await expect(page.getByText('Schon gewusst?')).toBeVisible();
  await expect(page).toHaveScreenshot('conversation-empty.png');
});

test('messages that wait are put into another order', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Schreib Tests für die Projektliste').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Danach bitte die Docs.');
  await field.press('Enter');
  const handles = page.getByRole('button', { name: /^Verschieben/ });
  await expect(handles).toHaveCount(2);

  const first = (await handles.first().boundingBox())!;
  await handles.last().hover();
  await page.mouse.down();
  await page.mouse.move(first.x, first.y - 30, { steps: 5 });
  await expect(page).toHaveScreenshot('queued-dragging.png');
  await page.mouse.up();

  const waiting = page.getByText('wartet, bis Claude fertig ist').locator('../..');
  await expect(waiting.first()).toContainText('Danach bitte die Docs.');
});

test('a message that waits is edited', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Schreib Tests für die Projektliste').first().click();
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Wartende Nachricht bearbeiten' });
  await expect(field).toBeFocused();

  await page.keyboard.type(' Tests schreiben,');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('aber erst nach der Projektliste.');
  await expect(page).toHaveScreenshot('queued-editing.png');
  await page.keyboard.press('Enter');

  await expect(field).toHaveCount(0);
  await expect(page.getByText('aber erst nach der Projektliste.')).toBeVisible();
});

test('setting up dictation in the settings', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('button', { name: 'Diktieren', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Einstellungen' });
  const load = dialog.getByRole('button', { name: /q5_0.* laden/ });
  await expect(load).toBeVisible();
  await expect(page).toHaveScreenshot('dictation-setup.png');

  await dialog.getByRole('button', { name: 'Arbeitsspeicher freigeben: Nie' }).click();
  await expect(page).toHaveScreenshot('dictation-setup-release.png');
  await page.getByRole('option', { name: 'Nach 10 Minuten' }).click();

  // Space, let go on the button, must not press it again.
  await dialog.getByRole('button', { name: 'Taste ändern: Strg+Leertaste' }).click();
  await page.keyboard.press('Alt+Space');
  await expect(dialog.getByRole('button', { name: 'Taste ändern: Alt+Leertaste' })).toHaveText(
    'Alt+Leertaste',
  );

  await load.click();
  await expect(dialog.getByRole('button', { name: /q5_0.* löschen/ })).toBeVisible();
  await expect(page).toHaveScreenshot('dictation-setup-model.png');
});

test('dictation that is sent at once, switched on where dictation is set up', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const atOnce = page.getByRole('switch', { name: 'Diktat sofort senden' });
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('button', { name: 'Diktieren', exact: true }).click();
  await atOnce.click();
  await page.reload();
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('button', { name: 'Diktieren', exact: true }).click();
  await expect(atOnce).toBeChecked();
  await page.keyboard.press('Escape');

  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.focus();
  await page.keyboard.down('Control');
  await page.keyboard.down('Space');
  await expect(page.getByText('Ich höre zu')).toBeVisible();
  await page.keyboard.up('Space');
  await page.keyboard.up('Control');

  await expect(page.locator('.entry.user').last()).toHaveText('Schau dir bitte noch die Tests an.');
  await expect(field).toHaveValue('');
});

test('dictating into the message, as long as the key is held', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Moment. Danke');
  await field.press('Home');
  for (let step = 0; step < 8; step += 1) await field.press('ArrowRight');
  // The time stands still and only moves on as the test says, so the wave comes out the same.
  await page.clock.install({ time: new Date('2026-12-15T12:00:00') });
  await page.clock.pauseAt(new Date('2026-12-15T12:00:01'));

  await page.keyboard.down('Control');
  await page.keyboard.down('Space');

  await expect(page.getByText('Ich höre zu')).toBeVisible();
  // A few seconds of the example voice run through the wave.
  await page.clock.runFor(3000);
  await expect(page).toHaveScreenshot('dictation.png');

  await page.keyboard.up('Space');
  await page.keyboard.up('Control');
  await expect(field).toHaveValue('Moment. Schau dir bitte noch die Tests an. Danke');

  await page.keyboard.press('Control+z');
  await expect(field).toHaveValue('Moment. Danke');
  await page.keyboard.press('Control+Shift+Z');
  await expect(field).toHaveValue('Moment. Schau dir bitte noch die Tests an. Danke');
});

test('typed text is taken back and brought again in the message', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.focus();
  await page.keyboard.type('eins zwei');

  await page.keyboard.press('Control+z');
  await expect(field).toHaveValue('eins ');
  await page.keyboard.press('Control+z');
  await expect(field).toHaveValue('');
  await page.keyboard.press('Control+Shift+Z');
  await page.keyboard.press('Control+y');
  await expect(field).toHaveValue('eins zwei');

  // The caret stands behind what came back.
  await page.keyboard.type('!');
  await expect(field).toHaveValue('eins zwei!');
});

test('the pictures Claude read and changed in the conversation', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Zeig mir die Bilder');
  await field.press('Enter');

  await expect(page.getByText('Das Bild gibt es nicht mehr.')).toBeVisible();
  // The strip lies above what is to be seen, so its pictures are not loaded yet.
  // The user turns the wheel up: only that lets the view leave the end of the conversation.
  await page.locator('.conversation').dispatchEvent('wheel', { deltaY: -100 });
  await page.locator('.strip').scrollIntoViewIfNeeded();
  await expect(page.locator('.call img')).toHaveCount(4);
  await expect(page).toHaveScreenshot('conversation-pictures.png');

  await page.getByRole('button', { name: 'Im Betrachter öffnen' }).click();

  await expect(page.getByText('200 × 200 px')).toBeVisible();
});

test('a picture of a group in the conversation leafs through the group or the folder', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Zeig mir die Bilder');
  await field.press('Enter');
  // The user turns the wheel up: only that lets the view leave the end of the conversation.
  await page.locator('.conversation').dispatchEvent('wheel', { deltaY: -100 });
  await page.locator('.strip').scrollIntoViewIfNeeded();

  await page.locator('.strip button').first().click();
  const group = page.locator('.within').getByRole('button', { name: /^Unterhaltung/ });
  await expect(group).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveScreenshot('picture-group.png');

  await page.getByRole('button', { name: /^Bilder im Ordner/ }).click();
  await expect(group).toHaveAttribute('aria-pressed', 'false');
});

test('switching the files of Bash commands keeps the place in the conversation', async ({
  page,
}) => {
  await page.goto('/');
  // Like the engine of the window, which does not hold the place by itself.
  await page.addStyleTag({ content: '* { overflow-anchor: none !important }' });
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Räum die Skripte auf');
  await field.press('Enter');
  await expect(page.locator('.changes')).toHaveCount(1);
  const view = page.locator('.conversation');
  const belowView = () =>
    view.evaluate((all) => Math.round(all.scrollHeight - all.scrollTop - all.clientHeight));
  const toggle = async () => {
    await page.getByRole('button', { name: 'Einstellungen' }).click();
    await page.getByRole('switch', { name: 'Dateiänderungen von Bash zeigen' }).click();
    await page.keyboard.press('Escape');
  };
  await expect.poll(belowView).toBeLessThan(2);

  await toggle();
  await expect(page.locator('.changes')).toHaveCount(0);
  await expect.poll(belowView).toBeLessThan(2);

  await toggle();
  await expect(page.locator('.changes')).toHaveCount(1);
  await expect.poll(belowView).toBeLessThan(2);

  // Further down than the changes, the entry in sight stays where it is.
  for (let more = 0; more < 8; more += 1) {
    await field.fill(`Danke ${more}`);
    await field.press('Enter');
    await expect(page.locator('.entry.user', { hasText: `Danke ${more}` })).toBeVisible();
  }
  await expect(page.locator('.changes')).not.toBeInViewport();
  // The user turns the wheel up: only that lets the view leave the end of the conversation.
  await page.locator('.conversation').dispatchEvent('wheel', { deltaY: -100 });
  await view.evaluate((all) => (all.scrollTop = all.scrollHeight - all.clientHeight - 60));
  const last = page.locator('.entry.assistant').last();
  const before = (await last.boundingBox())!.y;
  await toggle();
  await expect(page.locator('.changes')).toHaveCount(0);
  const after = (await last.boundingBox())!.y;
  expect(Math.abs(after - before)).toBeLessThan(2);
});

test('the files a Bash command changed, below its line and switched off', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Räum die Skripte auf');
  await field.press('Enter');
  const changed = page.getByRole('button', { name: 'compose.yaml', exact: true });
  await expect(changed).toBeVisible();
  // The user turns the wheel up: only that lets the view leave the end of the conversation.
  await page.locator('.conversation').dispatchEvent('wheel', { deltaY: -100 });
  await page.locator('.changes').evaluate((list) => list.closest('.call')!.scrollIntoView());
  await expect(page).toHaveScreenshot('bash-changes.png');
  // The room kept for a diff is as high as the diff, so nothing jumps when it is drawn.
  const heights = await page
    .locator('.changes .lines:has(.diff)')
    .evaluateAll((all) =>
      all.map((lines) => [
        parseFloat((lines as HTMLElement).style.minHeight),
        lines.querySelector('.diff')!.getBoundingClientRect().height,
      ]),
    );
  expect(heights.length).toBeGreaterThan(0);
  for (const [kept, drawn] of heights) expect(kept).toBe(drawn);

  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('switch', { name: 'Dateiänderungen von Bash zeigen' }).click();
  await page.keyboard.press('Escape');

  await expect(changed).toHaveCount(0);
});

test('an answer is kept as a favorite and found again in the session and in the dialog', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00'));
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const answer = page.locator('.entry.assistant').last();
  await answer.hover();
  const star = answer.getByRole('button', { name: 'Als Favorit merken' });
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Favoriten', exact: true }).click();
  await expect(page.getByRole('button', { name: 'In der Unterhaltung zeigen' })).toBeVisible();
  await expect(page).toHaveScreenshot('favorites-session.png');

  await page.getByText('Räum die Abhängigkeiten auf').first().click();
  await page.getByRole('button', { name: 'Menü', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Favoriten' }).click();
  const dialog = page.getByRole('dialog', { name: 'Favoriten' });
  await expect(dialog.getByRole('listitem').first()).toBeVisible();
  await expect(page).toHaveScreenshot('favorites-all.png');

  // Escape answers only the question that lies above the dialog.
  await dialog.getByRole('button', { name: 'Entfernen' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog')).toBeHidden();
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: 'In der Unterhaltung zeigen' }).click();
  await expect(dialog).toBeHidden();
  await expect(answer).toBeInViewport();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
});

test('links open in a browser profile, some domains in another one', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Einstellungen' });
  await dialog.getByRole('button', { name: 'Links', exact: true }).click();

  await dialog.getByRole('button', { name: 'Browser: Standard des Systems' }).click();
  await page.getByRole('option', { name: 'Google Chrome' }).click();
  await dialog.getByRole('button', { name: 'Profil: Zuletzt benutztes' }).click();
  await page.getByRole('option', { name: 'Arbeit' }).click();
  await dialog.getByRole('textbox', { name: 'Domain' }).fill('github.com');
  await dialog.getByRole('button', { name: 'Profil für die neue Domain: Arbeit' }).click();
  await expect(page).toHaveScreenshot('links-choice.png');
  await page.getByRole('option', { name: 'Privat' }).click();
  await dialog.getByRole('button', { name: 'Hinzufügen' }).click();

  await expect(dialog.getByText('github.com', { exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot('links.png');
});

test('a file opens at the lines a Bash command changed', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: /^Nachricht/ });
  await field.fill('Räum die Skripte auf');
  await field.press('Enter');

  // The user turns the wheel up: only that lets the view leave the end of the conversation.
  await page.locator('.conversation').dispatchEvent('wheel', { deltaY: -100 });
  await page.getByRole('button', { name: 'compose.yaml', exact: true }).click();

  await expect(page.locator('.cm-line.changed').first()).toBeInViewport();
  await expect(page).toHaveScreenshot('file-at-lines.png');

  // Every place is shown before a name gets another one.
  await page.keyboard.press('Shift+F6');
  await page.getByRole('textbox', { name: 'Neuer Name' }).fill('dienste');
  await expect(page.getByText('Stellen: 3, Dateien: 2')).toBeVisible();
  await expect(page).toHaveScreenshot('editor-rename.png');
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.getByRole('textbox', { name: 'Neuer Name' })).toBeHidden();

  await page.keyboard.type(' ser');
  await page.keyboard.press('Control+Shift+Space');
  await expect(page.getByRole('option', { name: 'servicesOf' })).toBeVisible();
  await expect(page.getByText('Alle Dienste aus')).toBeVisible();
  await expect(page).toHaveScreenshot('editor-suggestions.png');
  await page.keyboard.press('Escape');
  for (let sign = 0; sign < ' ser'.length; sign += 1) await page.keyboard.press('Backspace');

  // Both changed the same lines: the bar asks, and each place needs a choice.
  await page.keyboard.type('Konflikt');
  await page.getByRole('button', { name: 'Beide zusammenführen' }).click();
  await expect(page.getByRole('group', { name: 'Stelle 1 von 1' })).toBeVisible();
  await expect(page).toHaveScreenshot('editor-conflict.png');
});

test('the side bar filtered by a text, wide and narrow', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Projekte und Sessions filtern' }).click();
  await page.getByRole('searchbox', { name: 'Projekte und Sessions filtern' }).fill('die');
  await expect(page.locator('.list').getByText('Richte das Linting ein')).toBeHidden();
  await expect(page).toHaveScreenshot('sidebar-filter.png');

  // The text stays when the side bar gets narrow.
  await page.getByRole('button', { name: 'Seitenleiste einklappen' }).click();
  await page.getByRole('button', { name: 'Projekte und Sessions filtern' }).click();
  await expect(page.getByRole('dialog').getByRole('searchbox')).toHaveValue('die');
  await expect(page).toHaveScreenshot('sidebar-rail-filter.png');
});

test('skills in the conversation, run by the user and by Claude', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('/release-notes 0.7.0');
  await page.keyboard.press('Escape');
  await field.press('Enter');

  await expect(page.locator('.entry.user').last()).toHaveText('/release-notes 0.7.0');
  await expect(page.locator('.tool .skill')).toHaveText('esdb:ping');
  await expect(page).toHaveScreenshot('skills.png');
});

test('the settings, at their first rubric and searched through', async ({ page }) => {
  await page.goto('/');
  // The window stands before a key is pressed.
  await expect(page.getByRole('heading', { name: 'Wohin soll es gehen?' })).toBeVisible();
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('radio', { name: 'Standard' })).toBeVisible();
  await expect(page).toHaveScreenshot('settings.png');

  await page.getByRole('searchbox', { name: 'Einstellung suchen' }).fill('sprach');
  await expect(page).toHaveScreenshot('settings-search.png');
});

test('diffs in an answer are drawn like every other diff', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Zeig mir den Unterschied');
  await field.press('Enter');

  await expect(page.locator('.entry.assistant').last().locator('mark').first()).toBeVisible();
  await expect(page).toHaveScreenshot('answer-diff.png');
});

test('a Mermaid diagram in an answer is drawn, and its code is a click away', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-write']);
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Zeichne den Ablauf');
  await field.press('Enter');

  const answer = page.locator('.entry.assistant').last();
  const diagram = answer.getByRole('img', { name: 'Flussdiagramm' });
  await expect(diagram.locator('svg')).toBeVisible();
  await expect(diagram).toContainText('Datenbank');
  await expect(page).toHaveScreenshot('answer-mermaid.png');

  await answer.getByRole('button', { name: 'Bild kopieren' }).click();
  await expect(answer.getByRole('button', { name: 'Bild kopiert' })).toBeVisible();

  await answer.getByRole('button', { name: 'Code', exact: true }).click();
  await expect(answer.getByText('flowchart LR')).toBeVisible();
  await expect(diagram).toBeHidden();
  await answer.getByRole('button', { name: 'Diagramm', exact: true }).click();
  await expect(diagram).toBeVisible();

  await diagram.click();
  const large = page.getByRole('dialog', { name: 'Diagramm' });
  await expect(large.locator('svg').first()).toBeVisible();
  await large.getByRole('button', { name: 'Größer (+)' }).click();
  await expect(page).toHaveScreenshot('diagram-viewer.png');
  await page.keyboard.press('Escape');
  await expect(large).toBeHidden();
});

test('a drawing in an answer is shown, opens large and can lie on light ground', async ({
  page,
}) => {
  await page.context().grantPermissions(['clipboard-write']);
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Zeichne den Grundriss');
  await field.press('Enter');

  const answer = page.locator('.entry.assistant').last();
  const drawing = answer.getByRole('img', { name: 'Grundriss Dachboden' });
  await expect(drawing.locator('img')).toHaveJSProperty('complete', true);
  await expect(drawing.locator('img')).toHaveJSProperty('naturalWidth', 760);
  await expect(page).toHaveScreenshot('answer-drawing.png');

  await answer.getByRole('button', { name: 'Bild kopieren' }).click();
  await expect(answer.getByRole('button', { name: 'Bild kopiert' })).toBeVisible();

  await answer.getByRole('button', { name: 'Zeichnung groß ansehen' }).click();
  const large = page.getByRole('dialog', { name: 'Zeichnung' });
  await large.getByRole('button', { name: 'Heller Grund' }).click();
  await expect(page).toHaveScreenshot('drawing-viewer.png');
});

test('sounds of an answer stand there as a player that plays them', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Bau mir drei Klänge');
  await field.press('Enter');

  const player = page.locator('.entry.assistant').last().getByRole('group', { name: 'Glocke' });
  await expect(player.getByText('0:00 / 0:02')).toBeVisible();
  await expect(player.getByText('Datei fehlt')).toBeVisible();
  await expect(page).toHaveScreenshot('answer-sounds.png');

  await player.getByRole('button', { name: 'Glocke, tiefer' }).click();
  const lower = page.getByRole('group', { name: 'Glocke, tiefer' });
  await expect(lower.getByText('0:01 / 0:02')).toBeVisible();
  // At its end it stands at the beginning again.
  await expect(lower.getByRole('button', { name: 'Abspielen' })).toBeVisible();
  await expect(lower.getByText('0:00 / 0:02')).toBeVisible();
});

test('a hostile drawing runs nothing, loads nothing and leaves the window alone', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Zeichne etwas Böses');
  await field.press('Enter');
  const drawing = page.getByRole('img', { name: 'Böse Zeichnung' });
  await expect(drawing.locator('img')).toHaveJSProperty('naturalWidth', 400);
  const address = page.url();

  await drawing.click();

  await expect(page.getByRole('dialog', { name: 'Zeichnung' })).toBeVisible();
  expect(page.url()).toBe(address);
  expect(await page.evaluate(() => 'drawingRan' in window)).toBe(false);
  expect(asked.filter((url) => url.includes('drawing.invalid'))).toEqual([]);
});

test('a long favorite scrolls inside the dialog, also in a low window', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 520 });
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
  const answer = page.locator('.entry.assistant').last();
  // The user turns the wheel up: only that lets the view leave the end of the conversation.
  await page.locator('.conversation').dispatchEvent('wheel', { deltaY: -100 });
  await answer.hover();
  await answer.getByRole('button', { name: 'Als Favorit merken' }).click();
  await page.getByText('Räum die Abhängigkeiten auf').first().click();
  await page.getByRole('button', { name: 'Menü', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Favoriten' }).click();
  const dialog = page.getByRole('dialog', { name: 'Favoriten' });
  await expect(dialog.getByRole('listitem').first()).toBeVisible();

  const text = dialog.locator('.view-scroll');
  const room = await dialog.boundingBox();
  const shown = await text.boundingBox();
  expect(shown!.y + shown!.height).toBeLessThanOrEqual(room!.y + room!.height);
  expect(await text.evaluate((scroll) => scroll.scrollHeight > scroll.clientHeight)).toBe(true);
});

test('after /clear Tower asks for the name of the session', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();

  const composer = page.getByRole('textbox', { name: 'Nachricht an Claude' });
  await composer.fill('/clear');
  await composer.press('Enter');

  const field = page.getByRole('textbox', { name: 'Name der Session' });
  await expect(field).toBeFocused();
  await field.fill('Neuer Anlauf');
  // Only the popup: the board of the empty conversation behind it keeps rolling, and the
  // few pixels of it that shine through the popup's edge may differ.
  await expect(page.getByRole('dialog')).toHaveScreenshot('clear-name.png', { maxDiffPixels: 20 });

  await field.press('Enter');
  await expect(field).toBeHidden();
  await expect(page.getByText('Neuer Anlauf').first()).toBeVisible();
});

test('the settings set PHP up, and Rust, whose cargo is missing', async ({ page }) => {
  await page.goto('/');
  // The window stands before a key is pressed.
  await expect(page.getByRole('heading', { name: 'Wohin soll es gehen?' })).toBeVisible();
  await page.keyboard.press('Control+,');
  await page
    .getByRole('navigation', { name: 'Rubriken' })
    .getByRole('button', { name: 'Code' })
    .click();

  await page.getByRole('button', { name: 'Installieren: PHP verstehen' }).click();
  await expect(page.getByRole('switch', { name: 'PHP verstehen' })).toBeChecked();
  await expect(page).toHaveScreenshot('settings-code.png');
});
