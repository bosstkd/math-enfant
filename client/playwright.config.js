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

// E2E_REPRISES_WEBKIT (entier 0–2, défaut 0) : reprises d'un test WebKit en échec. devpilot-verify.sh la fixe à 1
// seulement quand WebKit tourne avec les bibliothèques extraites sans sudo (contrôle d'hôte sauté) : ce WebKit
// local peut se fermer en cours de test sous charge (« Target page… has been closed »). Le test repris est
// signalé « flaky » ; un échec réel échoue deux fois. CI (WebKit installé normalement) : aucune reprise.
export const REPRISES_MAX = 2;
export function reprisesWebkit(valeur) {
  if (valeur === undefined || valeur === '') return 0;
  const n = Number(valeur);
  if (!Number.isInteger(n) || n < 0 || n > REPRISES_MAX) throw new Error(`E2E_REPRISES_WEBKIT : entier de 0 à ${REPRISES_MAX} attendu (${valeur})`);
  return n;
}

const coeurs = availableParallelism();
if (Number(process.env.E2E_WORKERS) > coeurs) {
  console.warn(`E2E_WORKERS=${process.env.E2E_WORKERS} plafonné à ${coeurs} (un worker par cœur au plus).`);
}
const facteur = facteurDelais(coeurs);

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
  workers: nombreWorkers(process.env.E2E_WORKERS, coeurs),
  timeout: DELAI_TEST_MS * facteur,
  expect: { timeout: DELAI_ATTENTE_MS * facteur },
  shard: partieChoisie(process.env.E2E_PARTIE),
  reporter: 'list',
  outputDir: './test-results',
  use: {
    baseURL: `http://127.0.0.1:${PORT}${BASE}`,
  },
  projects: navigateursChoisis(process.env.E2E_NAVIGATEURS).map((nom) => ({
    name: nom,
    use: { ...NAVIGATEURS[nom] },
    retries: nom === 'webkit' ? reprisesWebkit(process.env.E2E_REPRISES_WEBKIT) : 0,
  })),
  webServer: {
    command: commandeServeur(process.env.E2E_BUILD_FAIT),
    env: { BASE_HREF: BASE },
    url: `http://127.0.0.1:${PORT}${BASE}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
