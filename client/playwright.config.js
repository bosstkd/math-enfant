import { defineConfig, devices } from '@playwright/test';

// Tests dans un vrai navigateur (Chromium) : mise en page mesurée, parcours complet.
// L'interface est construite avec le préfixe de l'environnement de test puis servie par « vite preview ».
const BASE = '/test/les-maths-en-jouant/';
const PORT = 4173;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.js',
  fullyParallel: true,
  reporter: 'list',
  outputDir: './test-results',
  use: {
    baseURL: `http://127.0.0.1:${PORT}${BASE}`,
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort --bypass-lock`,
    env: { BASE_HREF: BASE },
    url: `http://127.0.0.1:${PORT}${BASE}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
