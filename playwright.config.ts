import { defineConfig, devices } from '@playwright/test';

// Screenshot-Tests der Oberfläche mit Beispieldaten, ohne Kern (ADR 0008). Aufruf: make e2e
export default defineConfig({
  testDir: 'ui/e2e',
  // Ein Ordner für alle Referenzbilder, ohne Plattform im Namen: Die Tests laufen immer im
  // selben Container.
  snapshotPathTemplate: 'ui/e2e/screenshots/{arg}{ext}',
  outputDir: 'test-results',
  reporter: 'list',
  forbidOnly: !!process.env.CI,
  // A picture taken a moment too early fails once in a while; in the CI it gets two more tries.
  retries: process.env.CI ? 2 : 0,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:5173',
    viewport: { width: 1180, height: 760 },
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
  },
  expect: {
    // Die laufende Zeit einer Runde ändert sich mit der Uhr und fehlt deshalb in den Bildern.
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      stylePath: 'ui/e2e/screenshot.css',
    },
  },
  webServer: {
    command: 'npx vite --config ui/vite.config.ts --host 127.0.0.1',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
  },
});
