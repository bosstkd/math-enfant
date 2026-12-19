import { availableParallelism } from 'node:os';
import { defineConfig, devices } from '@playwright/test';

// Tests dans de vrais navigateurs : mise en page mesurée, parcours complet.
// Trois moteurs : Chromium (Chrome Android), Firefox (Gecko) et WebKit (moteur de Safari iOS/iPadOS,
// utilisé par tous les navigateurs des iPhone et iPad visés).
// L'interface est construite avec le préfixe de l'environnement de test puis servie par « vite preview ».
const BASE = '/test/les-maths-en-jouant/';
const PORT = 4173;
// API réelle des tests navigateur (server/e2e/apiE2e.js), relayée par « vite preview » sous <préfixe>api.
export const PORT_API = 4180;
export const COMMANDE_API = 'node ../server/e2e/apiE2e.js';

export const NAVIGATEURS = {
  chromium: devices['Desktop Chrome'],
  firefox: devices['Desktop Firefox'],
  webkit: devices['Desktop Safari'],
};

// État du réseau vu par les navigateurs (story #299) : WebKit sous Linux lit `navigator.onLine` dans le moniteur réseau
// de GLib, qui par défaut (netlink) annonce « hors ligne » sur un hôte sans route par défaut — c'est le cas du
// conteneur des tests (réseau Docker `internal: true`). L'événement `online` n'y était alors jamais émis et la série
// jouée hors ligne n'était pas renvoyée (CI de main rouge, runs 91, 94 et 102 ; reproduit en local en forçant le
// moniteur netlink à « indisponible »). Le moniteur « base » de GLib considère le réseau présent : la joignabilité
// reste décidée par les tests eux-mêmes (relais coupé, `context.setOffline`), comme sur un appareil connecté.
export const RESEAU_NAVIGATEURS = Object.freeze({ GIO_USE_NETWORK_MONITOR: 'base' });

/** Options de lancement communes à tous les moteurs : environnement courant + `RESEAU_NAVIGATEURS`. */
export function optionsLancement(env = process.env) {
  return { env: { ...env, ...RESEAU_NAVIGATEURS } };
}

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
// tous les cœurs occupés. E2E_WORKERS (entier ≥ 1) impose un autre nombre, PLAFONNÉ au nombre de cœurs : au-delà,
// les navigateurs se disputent le processeur et les tests dépassent leurs délais.
export function nombreWorkers(valeur, coeurs = availableParallelism()) {
  const max = Math.max(1, coeurs);
  if (valeur === undefined || valeur === '') return max;
  const n = Number(valeur);
  if (!Number.isInteger(n) || n < 1) throw new Error(`E2E_WORKERS : entier ≥ 1 attendu (${valeur})`);
  return Math.min(n, max);
}

// Délais adaptés à la machine : calibrés sur 4 cœurs (COEURS_REFERENCE), multipliés sur une machine plus petite
// (2 cœurs : ×2 ; 1 cœur : ×4) où chaque navigateur est plus lent ; jamais réduits.
export const COEURS_REFERENCE = 4;
export const DELAI_TEST_MS = 30_000;
export const DELAI_ATTENTE_MS = 5_000;
export function facteurDelais(coeurs = availableParallelism()) {
  return Math.max(1, Math.ceil(COEURS_REFERENCE / Math.max(1, coeurs)));
}

// E2E_PARTIE (« i/n ») : n'exécute que la i-ème des n parties de la suite (répartition sur plusieurs machines ou
// jobs CI, en plus d'un job par navigateur). Vide : toute la suite.
export function partieChoisie(valeur) {
  if (valeur === undefined || valeur === '') return null;
  const m = /^(\d+)\/(\d+)$/.exec(valeur.trim());
  const [current, total] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
  if (!m || total < 1 || current < 1 || current > total) throw new Error(`E2E_PARTIE : « i/n » attendu avec 1 ≤ i ≤ n (${valeur})`);
  return { current, total };
}

const coeurs = availableParallelism();
if (Number(process.env.E2E_WORKERS) > coeurs) {
  console.warn(`E2E_WORKERS=${process.env.E2E_WORKERS} plafonné à ${coeurs} (un worker par cœur au plus).`);
}
const facteur = facteurDelais(coeurs);

// E2E_BUILD_FAIT=1 : client/dist vient d'être construit avec le même préfixe (devpilot-verify.sh) → servi tel quel,
// sans second `vite build`. Sinon `npm run build` (NODE_ENV=production : build de production même si l'environnement
// fixe NODE_ENV=development ; le service worker n'est enregistré que dans ce build).
export function commandeServeur(buildFait) {
  const servir = `npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort --bypass-lock`;
  return buildFait === '1' ? servir : `npm run build && ${servir}`;
}

// E2E_URL : adresse (sous le préfixe, terminée par « / ») d'une interface DÉJÀ démarrée, par exemple les services
// Docker relayés par scripts/relais-prefixe.mjs (scripts/preuve-wsl2-redeploiement.sh) : aucun serveur n'est lancé.
// Vide : interface construite puis servie par « vite preview » sur 127.0.0.1:4173, API réelle sur 127.0.0.1:4180.
export function cibleE2e(url, buildFait) {
  if (url) {
    if (!/^https?:\/\/[^/\s]+\/(\S*\/)?$/.test(url)) throw new Error(`E2E_URL : adresse http(s) terminée par « / » attendue (${url})`);
    return { baseURL: url, webServer: undefined };
  }
  const locale = `http://127.0.0.1:${PORT}${BASE}`;
  return {
    baseURL: locale,
    webServer: [
      // API réelle (Express + MongoDB, server/e2e/apiE2e.js) : appelée par e2e/apiReelle.e2e.js à travers le relais
      // <préfixe>api de « vite preview » (vite.config.js) ; les autres tests interceptent /api/** (page.route).
      {
        command: COMMANDE_API,
        env: { E2E_PORT_API: String(PORT_API) },
        url: `http://127.0.0.1:${PORT_API}/api/sante`,
        reuseExistingServer: false,
        timeout: 180_000, // premier lancement : binaire mongod téléchargé une fois (~/.cache/mongodb-binaries)
      },
      {
        command: commandeServeur(buildFait),
        env: { BASE_HREF: BASE, PORT: String(PORT_API) },
        url: locale,
        reuseExistingServer: false,
        timeout: 120_000,
      },
    ],
  };
}
const cible = cibleE2e(process.env.E2E_URL, process.env.E2E_BUILD_FAIT);

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.js',
  fullyParallel: true,
  workers: nombreWorkers(process.env.E2E_WORKERS, coeurs),
  timeout: DELAI_TEST_MS * facteur,
  expect: { timeout: DELAI_ATTENTE_MS * facteur },
  shard: partieChoisie(process.env.E2E_PARTIE),
  // Aucune reprise, sur aucun moteur ni aucune machine (le WebKit local contourné compris) : une instabilité échoue
  // au premier essai au lieu d'être cachée par une relance ; un test qui serait marqué « flaky » échoue aussi.
  retries: 0,
  failOnFlakyTests: true,
  reporter: 'list',
  outputDir: './test-results',
  use: {
    baseURL: cible.baseURL,
    // Le build de production enregistre un service worker (story #244) : bloqué ici, car une requête servie par lui
    // échapperait à l'API simulée (page.route). Il est testé à part : playwright.application.config.js.
    serviceWorkers: 'block',
    launchOptions: optionsLancement(),
  },
  projects: navigateursChoisis(process.env.E2E_NAVIGATEURS).map((nom) => ({
    name: nom,
    use: { ...NAVIGATEURS[nom] },
  })),
  webServer: cible.webServer,
});
