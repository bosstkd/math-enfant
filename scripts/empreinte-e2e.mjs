#!/usr/bin/env node
// Empreinte des entrées de la suite Playwright pour un navigateur (devpilot-verify.sh) : une suite déjà passée au
// vert avec exactement les mêmes entrées n'est pas rejouée (cache local de résultats, ~/.cache/maths-en-jouant/e2e).
// Sur une machine de moins de 4 cœurs, où la suite est longue (délais allongés), seule la première vérification
// après un changement la joue ; un navigateur déjà vérifié est sauté, les autres sont joués.
// Entrées : contenu (et chemin) de chaque fichier du dépôt qui peut changer le résultat — client/ (sources, tests
// e2e, configuration, verrou npm), partage/, server/src, server/e2e, verrou npm du serveur, préparation des
// navigateurs — plus le navigateur, la version de Node et les variables qui orientent la suite (E2E_*, BASE_HREF).
// Le cache n'est jamais utilisé par la CI (qui lance toujours la suite) ; E2E_CACHE=0 le désactive ici.
// Usage : node scripts/empreinte-e2e.mjs <navigateur>
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ENTREES = ['client/', 'partage/', 'server/src/', 'server/e2e/', 'server/package.json', 'server/package-lock.json', 'scripts/preparer-navigateur.sh', 'scripts/paquets-navigateur.mjs'];
// Variables d'environnement sans effet sur le résultat d'un navigateur donné (cache lui-même, nombre de workers, liste
// des navigateurs, exigence de disponibilité, build déjà fait — client/dist est reconstruit depuis les mêmes sources).
// E2E_PARTIE, elle, compte : une partie de la suite ne vaut pas la suite entière.
export const VARIABLES_IGNOREES = ['E2E_CACHE', 'E2E_WORKERS', 'E2E_NAVIGATEURS', 'E2E_OBLIGATOIRE', 'E2E_BUILD_FAIT'];

/** Fichiers pris en compte (suivis + nouveaux non ignorés), triés. */
export function fichiersE2e(racine) {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: racine, encoding: 'utf8' })
    .split('\0')
    .filter((f) => f && ENTREES.some((e) => (e.endsWith('/') ? f.startsWith(e) : f === e)) && existsSync(join(racine, f)))
    .sort();
}

/** Empreinte SHA-256 (hexadécimal) des entrées de la suite pour `navigateur`. */
export function empreinteE2e({ racine, navigateur, env = process.env, versionNode = process.version }) {
  const h = createHash('sha256');
  h.update(`navigateur\0${navigateur}\0node\0${versionNode}\0`);
  const variables = Object.keys(env).filter((n) => (/^E2E_/.test(n) || n === 'BASE_HREF') && !VARIABLES_IGNOREES.includes(n)).sort();
  for (const n of variables) h.update(`env\0${n}\0${env[n]}\0`);
  for (const f of fichiersE2e(racine)) {
    h.update(`fichier\0${f}\0`);
    h.update(readFileSync(join(racine, f)));
    h.update('\0');
  }
  return h.digest('hex');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const navigateur = process.argv[2];
  if (!navigateur) {
    console.error('Usage : node scripts/empreinte-e2e.mjs <navigateur>');
    process.exit(2);
  }
  process.stdout.write(`${empreinteE2e({ racine: join(dirname(fileURLToPath(import.meta.url)), '..'), navigateur })}\n`);
}
