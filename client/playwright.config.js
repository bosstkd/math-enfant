import { defineConfig, devices } from '@playwright/test';

// Tests dans de vrais navigateurs : mise en page mesurée, parcours complet.
// Trois moteurs : Chromium (Chrome Android), Firefox (Gecko) et WebKit (moteur de Safari iOS/iPadOS,
// utilisé par tous les navigateurs des iPhone et iPad visés).
// L'interface est construite avec le préfixe de l'environnement de test puis servie par « vite preview ».
const BASE = '/test/les-maths-en-jouant/';
const PORT = 4173;

export const NAVIGATEURS = {
  chromium: devices['Desktop Chrome'],
  firefox: devices['Desktop Firefox'],
  webkit: devices['Desktop Safari'],
};

// E2E_NAVIGATEURS (ex. « chromium,webkit ») : moteurs retenus ; défaut : les trois.
export function navigateursChoisis(valeur) {
  const noms = (valeur || Object.keys(NAVIGATEURS).join(','))
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
  const inconnus = noms.filter((n) => !(n in NAVIGATEURS));
  if (inconnus.length) throw new Error(`E2E_NAVIGATEURS : navigateur inconnu (${inconnus.join(', ')})`);
  return noms;
}

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.js',
  fullyParallel: true,
  reporter: 'list',
  outputDir: './test-results',
  use: {
    baseURL: `http://127.0.0.1:${PORT}${BASE}`,
  },
  projects: navigateursChoisis(process.env.E2E_NAVIGATEURS).map((nom) => ({ name: nom, use: { ...NAVIGATEURS[nom] } })),
  webServer: {
    command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort --bypass-lock`,
    env: { BASE_HREF: BASE },
    url: `http://127.0.0.1:${PORT}${BASE}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
