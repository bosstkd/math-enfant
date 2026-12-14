import { availableParallelism } from 'node:os';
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

// Durée : les tests attendent surtout le navigateur ; un worker par cœur (au lieu de la moitié par défaut) garde
// tous les cœurs occupés. E2E_WORKERS (entier ≥ 1) impose un autre nombre.
export function nombreWorkers(valeur, coeurs = availableParallelism()) {
  if (valeur === undefined || valeur === '') return Math.max(1, coeurs);
  const n = Number(valeur);
  if (!Number.isInteger(n) || n < 1) throw new Error(`E2E_WORKERS : entier ≥ 1 attendu (${valeur})`);
  return n;
}

// E2E_BUILD_FAIT=1 : client/dist vient d'être construit avec le même préfixe (devpilot-verify.sh) → servi tel quel,
// sans second `vite build`.
export function commandeServeur(buildFait) {
  const servir = `npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort --bypass-lock`;
  return buildFait === '1' ? servir : `npx vite build && ${servir}`;
}

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.js',
  fullyParallel: true,
  workers: nombreWorkers(process.env.E2E_WORKERS),
  reporter: 'list',
  outputDir: './test-results',
  use: {
    baseURL: `http://127.0.0.1:${PORT}${BASE}`,
  },
  projects: navigateursChoisis(process.env.E2E_NAVIGATEURS).map((nom) => ({ name: nom, use: { ...NAVIGATEURS[nom] } })),
  webServer: {
    command: commandeServeur(process.env.E2E_BUILD_FAIT),
    env: { BASE_HREF: BASE },
    url: `http://127.0.0.1:${PORT}${BASE}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
