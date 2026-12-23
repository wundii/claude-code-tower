import { expect, test, type Page } from '@playwright/test';

/** Opens the example session whose turn is over: it is the user's turn there. */
async function openSession(page: Page) {
  await page.goto('/');
  await page
    .getByRole('button', { name: /Welche Befehle hat das Makefile/ })
    .first()
    .click();
  await expect(page.getByText('make help', { exact: true }).first()).toBeVisible();
}

/** Plays what the window reports while files are dragged over it. */
async function drag(page: Page, detail: { kind: string; paths?: string[] }) {
  await page.evaluate(
    (drag) => window.dispatchEvent(new CustomEvent('tower-example-drag', { detail: drag })),
    detail,
  );
}

/** Puts something into the field as the clipboard would: an image or a text. */
async function paste(page: Page, what: { text?: string; image?: boolean }) {
  await page.getByLabel('Nachricht an Claude …').evaluate((field, pasted) => {
    const data = new DataTransfer();
    if (pasted.text !== undefined) data.setData('text/plain', pasted.text);
    if (pasted.image) {
      // A red square, drawn here so the picture needs no file.
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const context = canvas.getContext('2d')!;
      context.fillStyle = 'rgb(220, 40, 60)';
      context.fillRect(0, 0, 64, 64);
      const bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]!), (char) =>
        char.charCodeAt(0),
      );
      data.items.add(new File([bytes], 'screenshot.png', { type: 'image/png' }));
    }
    field.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, what);
}

test('files dragged over the window show where they land', async ({ page }) => {
  await openSession(page);

  await drag(page, { kind: 'enter' });

  await expect(page.getByText('Dateien hier ablegen')).toBeVisible();
  await expect(page).toHaveScreenshot('composer-drop-target.png');
});

test('dropped files are mentioned, a pasted image and a large pasted text go along', async ({
  page,
}) => {
  await openSession(page);
  const field = page.getByLabel('Nachricht an Claude …');

  await field.fill('Sieh dir das an:');
  await drag(page, {
    kind: 'drop',
    paths: [
      '/home/beispiel/Projekte/claude-code-tower/Makefile',
      '/home/beispiel/Bilder/mein bild.png',
    ],
  });
  await expect(field).toHaveValue(
    'Sieh dir das an: @Makefile @"/home/beispiel/Bilder/mein bild.png" ',
  );

  await paste(page, { image: true });
  await expect(page.getByText('Bild 1', { exact: true })).toBeVisible();

  const large = Array.from({ length: 42 }, (_, index) => `Zeile ${index + 1} des Protokolls`).join(
    '\n',
  );
  await paste(page, { text: large });
  await expect(field).toHaveValue(/\[Eingefügter Text #1 · Zeilen: 42 · Zeichen: [\d.]+\]/);
  await page.getByLabel('Eingefügten Text 1 ansehen').click();
  await expect(page.locator('.attachments pre')).toContainText('Zeile 42 des Protokolls');

  await expect(page).toHaveScreenshot('composer-attachments.png');

  await page.getByRole('button', { name: 'Senden' }).click();

  const sent = page.locator('.entry.user').last();
  await expect(sent).toContainText('[Eingefügter Text #1');
  // The image stands there as a small picture, not as a mark.
  await expect(sent).not.toContainText('[Image #1]');
  await expect(sent.getByRole('button', { name: 'Bild 1' })).toBeVisible();
  await expect(sent).not.toContainText('Zeile 42 des Protokolls');
  await expect(page.locator('.attachments')).toHaveCount(0);

  // What went out can be looked at again in the conversation.
  await sent.getByRole('button', { name: /\[Eingefügter Text #1/ }).click();
  await expect(sent.locator('pre')).toContainText('Zeile 42 des Protokolls');
  await expect(page).toHaveScreenshot('sent-paste.png');
});

test('an image of a message can be looked at again, before and after it is sent', async ({
  page,
}) => {
  await openSession(page);
  const field = page.getByLabel('Nachricht an Claude …');

  await paste(page, { image: true });
  await page.locator('.attachments').getByRole('button', { name: 'Bild 1', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Bild 1' });
  await expect(dialog.getByRole('img', { name: 'Bild 1' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await paste(page, { image: true });
  await field.fill('Schau dir die beiden Stellen an');
  await page.getByRole('button', { name: 'Senden' }).click();

  const sent = page.locator('.entry.user').last();
  await expect(sent.locator('img')).toHaveCount(2);
  await expect(page).toHaveScreenshot('sent-images.png');

  await sent.getByRole('button', { name: 'Bild 2' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Bild 2' }).getByRole('img', { name: 'Bild 2' }),
  ).toBeVisible();
  await expect(page).toHaveScreenshot('sent-image-large.png');
});

test('an image that cannot go along is refused with the reason', async ({ page }) => {
  await openSession(page);

  await page.getByLabel('Nachricht an Claude …').evaluate((field) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(3_700_001)], 'gross.png', { type: 'image/png' }));
    field.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });

  await expect(page.getByRole('alert')).toContainText('Mehr als 3,7 MB gehen nicht mit.');
  await expect(page).toHaveScreenshot('composer-image-refused.png');
});

test('the templates: pick one, keep the text as a new one, rename, delete', async ({ page }) => {
  await openSession(page);
  const field = page.getByLabel('Nachricht an Claude …');
  await field.fill('Fasse zusammen, was du in dieser Session getan hast.');

  await page.getByRole('button', { name: 'Vorlagen' }).click();
  await expect(page.getByRole('dialog', { name: 'Vorlagen' })).toBeVisible();
  await page.getByLabel('Name der neuen Vorlage').fill('Zusammenfassung');
  await page.getByRole('button', { name: 'Text als Vorlage speichern' }).click();
  await expect(page.getByText('Zusammenfassung', { exact: true })).toBeVisible();
  await page.getByLabel('„Review“ umbenennen').click();

  await expect(page).toHaveScreenshot('composer-templates.png');

  await page.getByLabel('Neuer Name für „Review“').fill('Durchsicht');
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByText('Durchsicht', { exact: true })).toBeVisible();

  await page.getByLabel('„Tests ergänzen“ löschen').click();
  await page.getByRole('button', { name: '„Tests ergänzen“ löschen' }).click();
  await expect(page.getByText('Tests ergänzen', { exact: true })).toHaveCount(0);

  await page.getByText('Durchsicht', { exact: true }).click();
  await expect(field).toHaveValue(
    /zusammen, was du in dieser Session getan hast\.\n\nSieh dir den Diff an/,
  );
});

test('a line as wide as Claude Code draws them fits into a message and into an answer', async ({
  page,
}) => {
  const line = '─'.repeat(96);
  // Wide enough that the window is not what breaks the line.
  await page.setViewportSize({ width: 1600, height: 760 });
  await openSession(page);
  const field = page.getByLabel('Nachricht an Claude …');

  await field.fill('─');
  await field.press('Enter');
  const short = await page.locator('.entry.user').last().boundingBox();
  await field.fill(line);
  await field.press('Enter');
  await expect(page.locator('.entry.user').last()).toHaveText(line);
  const long = await page.locator('.entry.user').last().boundingBox();
  const fitsIntoAnAnswer = await page
    .locator('.entry.assistant')
    .last()
    .evaluate((answer, text) => {
      const probe = document.createElement('span');
      probe.style.whiteSpace = 'nowrap';
      probe.textContent = text;
      answer.append(probe);
      const width = probe.getBoundingClientRect().width;
      probe.remove();
      return width <= parseFloat(getComputedStyle(answer).maxWidth);
    }, line);

  expect(long?.height).toBe(short?.height);
  expect(fitsIntoAnAnswer).toBe(true);
});

test('a message that waits is edited with its image and its large text', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Schreib Tests für die Projektliste').first().click();
  const field = page.getByLabel('Nachricht an Claude …');
  await field.fill('Prüf bitte dieses Protokoll:');
  await paste(page, { image: true });
  await paste(page, {
    text: Array.from({ length: 40 }, (_, line) => `Zeile ${line + 1}: alles in Ordnung`).join('\n'),
  });
  await expect(field).toHaveValue(/Eingefügter Text #1/);
  await field.press('Enter');
  await expect(page.locator('.queue .message')).toHaveCount(2);
  await expect(page).toHaveScreenshot('queued-waiting.png');

  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).last().click();
  const editor = page.getByRole('textbox', { name: 'Wartende Nachricht bearbeiten' });
  await expect(editor).toBeFocused();
  await page.keyboard.type(' Danke!');
  await expect(page).toHaveScreenshot('queued-editing-full.png');

  await page.keyboard.press('Enter');
  await expect(page.getByText(/Danke!/)).toBeVisible();
});

test('a jump to the end while the user reads further up', async ({ page }) => {
  await openSession(page);
  // The user turns the wheel up: only that lets the view leave the end of the conversation.
  await page.locator('.conversation').dispatchEvent('wheel', { deltaY: -100 });
  await page.locator('.conversation').evaluate((conversation) => conversation.scrollTo(0, 0));

  const jump = page.getByRole('button', { name: 'Zum Ende der Unterhaltung' });
  await expect(jump).toBeVisible();
  await expect(page).toHaveScreenshot('conversation-to-end.png');

  await jump.click();
  await expect(jump).toBeHidden();
});
