import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';
import svelteConfig from './ui/svelte.config.js';

export default ts.config(
  {
    ignores: [
      'node_modules/',
      'tmp/',
      '**/target/',
      'ui/dist/',
      'crates/',
      'docs/',
      '.ci/',
      'test-results/',
      'playwright-report/',
      // Aus dem Kern erzeugt (make bindings)
      'ui/src/lib/bridge/generated/',
      // Werkzeug-Ordner, z. B. Git-Worktrees anderer Claude-Sitzungen
      '.claude/',
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Regel O3 der Coding Guidelines: Nur die Brücke spricht Tauri an.
    files: ['ui/src/**'],
    ignores: ['ui/src/lib/bridge/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@tauri-apps/*'],
              message: 'Nur ui/src/lib/bridge spricht Tauri an (Coding Guidelines, Regel O3).',
            },
            {
              group: ['**/bridge/generated/*'],
              message: 'Erzeugte Dateien nur über ui/src/lib/bridge einbinden.',
            },
          ],
        },
      ],
    },
  },
  {
    // Das Spiel (Spec 0050) malt mit vielen kleinen Funktionen gleicher Form, von denen nicht
    // jede alle ihre Werte braucht.
    files: ['ui/src/lib/fundboot/*.js'],
    rules: { '@typescript-eslint/no-unused-vars': 'off' },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: ts.parser, svelteConfig } },
  },
);
