import { defineConfig, devices } from '@playwright/test';

// Nimmt die Bilder der README auf: die Oberfläche mit Beispieldaten, größer und schärfer als
// in den Screenshot-Tests. Kein Test, es wird nichts verglichen. Aufruf: make readme-shots
export default defineConfig({
  testDir: 'ui/e2e/readme',
  testMatch: '*.shots.ts',
  outputDir: 'test-results',
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:5173',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
  },
  webServer: {
    command: 'npx vite --config ui/vite.config.ts --host 127.0.0.1',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
  },
});
