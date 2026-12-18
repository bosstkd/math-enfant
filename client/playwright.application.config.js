import { defineConfig } from '@playwright/test';
import { DELAI_ATTENTE_MS, DELAI_TEST_MS, NAVIGATEURS, cibleE2e, facteurDelais, navigateursChoisis, nombreWorkers, optionsLancement } from './playwright.config.js';

// Application installable (story #244) et hors connexion (story #246) : tests navigateur de e2e/*.pwa.js.
// Chromium joue tous les fichiers (installabilité par le protocole DevTools et fenêtre --app : propres à Chromium) ;
// Firefox et WebKit jouent le hors connexion (`FICHIERS_TOUS_MOTEURS`, story #253), sans aucune branche par moteur.
// E2E_NAVIGATEURS restreint les moteurs (comme la suite e2e ; défaut les trois). Lancés par tests/lancer-tests.sh
// (script de test unique du conteneur « tests », job CI « tests ») et par devpilot-verify.sh : `npm run test:application`.
// Même interface que la suite e2e (build sous le préfixe de test, « vite preview » sur 127.0.0.1:4173), sans la vraie
// API (simulée par le relais de e2e/serviceWorker.js). E2E_URL : interface déjà démarrée (nginx).
const cible = cibleE2e(process.env.E2E_URL, process.env.E2E_BUILD_FAIT);
export const SERVEUR_INTERFACE = cible.webServer?.[1];
const facteur = facteurDelais();
// Chaque test lance son navigateur puis installe un service worker qui précache tout le build (police, sons, js) :
// ces préparatifs comptent dans le délai du test. Délai de la suite application = 2 × celui de la suite e2e
// (30 s dépassées par Firefox sur une machine chargée : répétition du déploiement de l'image tests).
export const MULTIPLE_DELAI_APPLICATION = 2;

// Fichiers *.pwa.js joués par les trois moteurs ; les autres (application.pwa.js) par Chromium seul.
export const FICHIERS_TOUS_MOTEURS = ['horsConnexion.pwa.js'];

/** Projets Playwright de la suite application pour les moteurs retenus. */
export function projetsApplication(noms) {
  return noms.map((nom) =>
    nom === 'chromium'
      ? // Chromium complet (nouveau mode sans écran, `channel: 'chromium'`) : critères d'installation et fenêtre --app
        // d'un vrai Chrome (le « headless shell » ne connaît pas les applications web).
        { name: nom, use: { ...NAVIGATEURS.chromium, channel: 'chromium' } }
      : { name: nom, use: { ...NAVIGATEURS[nom] }, testMatch: FICHIERS_TOUS_MOTEURS.map((f) => `**/${f}`) },
  );
}

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.pwa.js',
  fullyParallel: true,
  workers: nombreWorkers(process.env.E2E_WORKERS),
  timeout: DELAI_TEST_MS * MULTIPLE_DELAI_APPLICATION * facteur,
  expect: { timeout: DELAI_ATTENTE_MS * facteur },
  retries: 0,
  failOnFlakyTests: true,
  reporter: 'list',
  outputDir: './test-results/application',
  // optionsLancement : réseau vu présent par les navigateurs même sans route par défaut (conteneur des tests, story #299).
  use: { baseURL: cible.baseURL, serviceWorkers: 'allow', launchOptions: optionsLancement() },
  projects: projetsApplication(navigateursChoisis(process.env.E2E_NAVIGATEURS)),
  webServer: SERVEUR_INTERFACE && { ...SERVEUR_INTERFACE, env: { BASE_HREF: SERVEUR_INTERFACE.env.BASE_HREF } },
});
