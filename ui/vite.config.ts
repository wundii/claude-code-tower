import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ command }) => ({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // Im Dev-Server CSS direkt aus dem Komponenten-JS einfügen, im Build als Datei
  plugins: [svelte({ emitCss: command === 'build' })],
  clearScreen: false,
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  // make dev läuft im Host-Netz: nur lokal lauschen. make ui (Bridge-Netz) braucht 0.0.0.0.
  server: { host: process.env.VITE_HOST ?? '0.0.0.0', port: 5173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
  resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.ts'],
    // The global styles are read as text by styles.test.ts; without this they arrive empty.
    css: { include: [/src\/styles\//] },
    // Removes rendered components after each test
    setupFiles: ['@testing-library/svelte/vitest', './src/test-setup.ts'],
  },
}));
