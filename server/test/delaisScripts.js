// Délai des tests qui lancent des scripts bash (story #253). Ces tests rejouent de vrais scripts avec des commandes
// simulées (docker, git, npm…) : plusieurs secondes par lancement sur une machine chargée (devpilot-verify.sh, image
// tests rejouée par scripts/repeter-deploiement.mjs). Le délai de 5 s de Vitest, ou un délai de processus trop court,
// les fait échouer au hasard de la charge. Ce module n'est pas un test (aucun « .test.js ») : il est lu par
// vitest.config.js, qui range d'office chaque fichier concerné dans le projet « scripts » (délais ci-dessous), et par
// test/delaisScripts.test.js.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Délai minimal d'un test, d'un crochet ou d'un processus de script bash (ms). */
export const DELAI_SCRIPTS_MS = 60_000;

const LANCEMENT = /\b(spawnSync|spawn|execFileSync|execFile|execSync|exec)\s*\(/;
const SCRIPT_BASH = /['"`]bash['"`]|\.sh\b/;

/** Vrai si la source d'un test lance un processus et cite bash ou un fichier « .sh ». */
export function lanceDesScripts(source) {
  return LANCEMENT.test(source) && SCRIPT_BASH.test(source);
}

/** Fichiers « *.test.js » du dossier (chemins relatifs « test/… ») qui lancent des scripts bash, triés. */
export function fichiersDeScripts(dossier) {
  return readdirSync(dossier)
    .filter((f) => f.endsWith('.test.js') && lanceDesScripts(readFileSync(join(dossier, f), 'utf8')))
    .sort()
    .map((f) => `test/${f}`);
}

/**
 * Délais numériques écrits dans une source plus courts que DELAI_SCRIPTS_MS : `timeout: n` (test, describe ou
 * processus) et délai final d'un test `}, n)` (n ≥ 1000 : un intervalle `setInterval(…, 50)` n'est pas un délai).
 * Renvoie `[{ligne, valeur}]`.
 */
export function delaisTropCourts(source) {
  const trouves = [];
  source.split('\n').forEach((texte, i) => {
    for (const m of texte.matchAll(/\btimeout:\s*([\d_]+)\b|\},\s*([\d_]+)\s*\)/g)) {
      const valeur = Number((m[1] ?? m[2]).replaceAll('_', ''));
      if (m[2] !== undefined && valeur < 1000) continue;
      if (valeur < DELAI_SCRIPTS_MS) trouves.push({ ligne: i + 1, valeur });
    }
  });
  return trouves;
}
