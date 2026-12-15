import { defineConfig } from '@playwright/test';
import { DELAI_ATTENTE_MS, DELAI_TEST_MS, NAVIGATEURS, cibleE2e, facteurDelais, nombreWorkers } from './playwright.config.js';

// Application installable (story #244) : tests navigateur de e2e/*.pwa.js, dans Chromium seul (contrôle
// d'installabilité par le protocole DevTools, propre à Chromium). Lancés par tests/lancer-tests.sh (script de test
// unique du conteneur « tests », job CI « tests ») et par devpilot-verify.sh : `npm run test:application`.
// Même interface que la suite e2e (build sous le préfixe de test, « vite preview » sur 127.0.0.1:4173), sans l'API :
// l'accueil marche hors ligne et ces tests ne lisent aucun progrès. E2E_URL : interface déjà démarrée (nginx).
const cible = cibleE2e(process.env.E2E_URL, process.env.E2E_BUILD_FAIT);
export const SERVEUR_INTERFACE = cible.webServer?.[1];
const facteur = facteurDelais();

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.pwa.js',
  fullyParallel: true,
  workers: nombreWorkers(process.env.E2E_WORKERS),
  timeout: DELAI_TEST_MS * facteur,
  expect: { timeout: DELAI_ATTENTE_MS * facteur },
  retries: 0,
  failOnFlakyTests: true,
  reporter: 'list',
  outputDir: './test-results/application',
  use: { baseURL: cible.baseURL, serviceWorkers: 'allow' },
  // Chromium complet (nouveau mode sans écran, `channel: 'chromium'`) : critères d'installation et fenêtre --app
  // d'un vrai Chrome (le « headless shell » ne connaît pas les applications web).
  projects: [{ name: 'chromium', use: { ...NAVIGATEURS.chromium, channel: 'chromium' } }],
  webServer: SERVEUR_INTERFACE && { ...SERVEUR_INTERFACE, env: { BASE_HREF: SERVEUR_INTERFACE.env.BASE_HREF } },
});
