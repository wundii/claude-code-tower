import { expect, test } from '@playwright/test';
import windowConfig from '../../crates/tower-app/tauri.conf.json' with { type: 'json' };

// The window of the installed Tower has a Content Security Policy, the page of these tests has
// none. Here it gets the same one, changed as Tauri changes it: each `<style>` of the page gets
// a nonce, and with a nonce in it `'unsafe-inline'` no longer counts. Then the styles that
// CodeMirror, xterm.js and Mermaid put into the page themselves would be refused.
test.beforeEach(async ({ page }) => {
  await page.route('/', async (route) => {
    const response = await route.fetch();
    const nonces: string[] = [];
    const body = (await response.text()).replace(/<style/g, () => {
      nonces.push(`${nonces.length + 1}`);
      return `<style nonce="${nonces.length}"`;
    });
    const sources = ['style-src', ...nonces.map((nonce) => `'nonce-${nonce}'`)].join(' ');
    const policy = windowConfig.app.security.csp.replace('style-src', sources);
    await route.fulfill({
      response,
      body,
      headers: { ...response.headers(), 'content-security-policy': policy },
    });
  });
  await page.goto('/');
  await page.getByText('Welche Befehle hat das Makefile?').first().click();
});

test('the text of a file stands beside its line numbers', async ({ page }) => {
  await page.getByRole('button', { name: 'Dateien', exact: true }).click();
  const files = page.getByRole('region', { name: 'Dateien' });
  await files.getByRole('button', { name: /^README\.md/ }).click();
  await files.getByRole('button', { name: 'Öffnen', exact: true }).click();

  await expect(page.locator('.cm-scroller')).toHaveCSS('display', 'flex');
  await expect(page.locator('.cm-line').first()).toBeInViewport();
});

test('the terminal has its colours', async ({ page }) => {
  await page.getByLabel('Nachricht an Claude …').fill('/mcp');
  await page.keyboard.press('Enter');

  await expect(page.locator('.xterm-rows')).toContainText('/mcp');
  const colour = await page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--color-editor-text)';
    document.body.append(probe);
    return getComputedStyle(probe).color;
  });
  await expect(page.locator('.xterm-rows')).toHaveCSS('color', colour);
});

test('a Mermaid diagram has its colours', async ({ page }) => {
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('Zeichne den Ablauf');
  await field.press('Enter');

  const box = page.getByRole('img', { name: 'Flussdiagramm' }).locator('.node rect').first();
  await expect(box).toBeVisible();
  await expect(box).not.toHaveCSS('fill', 'rgb(0, 0, 0)');
});

test('the game starts', async ({ page }) => {
  const field = page.getByRole('textbox', { name: 'Nachricht an Claude …' });
  await field.fill('/tower:game');
  await field.press('Enter');

  await expect(page.getByRole('dialog', { name: 'Fundboot' }).locator('canvas')).toBeVisible();
});
