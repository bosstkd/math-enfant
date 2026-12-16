// Story #261 : tests/lancer-tests.sh (commande du conteneur « tests », job CI « tests ») exécuté pour de vrai sur une
// copie, avec un npm simulé : toutes les suites toujours lancées, code ≠ 0 au moindre échec, chaque suite en échec
// nommée (« SUITE EN ÉCHEC : … », relue et annotée par scripts/tests-conteneurs.sh).
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DELAI_SCRIPTS_MS } from './delaisScripts.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '../..');

/** Lance tests/lancer-tests.sh dans un dépôt factice ; NPM_ECHEC = « dossier:script » qui échouent. */
function lancer(echecs = '') {
  const dossier = mkdtempSync(join(tmpdir(), 'lancer-tests-'));
  try {
    for (const d of ['tests', 'server', 'client', 'bin']) mkdirSync(join(dossier, d));
    copyFileSync(join(racine, 'tests/lancer-tests.sh'), join(dossier, 'tests/lancer-tests.sh'));
    const journal = join(dossier, 'npm.log');
    writeFileSync(join(dossier, 'bin/npm'), `#!/usr/bin/env bash
appel="$(basename "$PWD"):$*"
echo "$appel" >> "${journal}"
case " $NPM_ECHEC " in *" $appel "*) exit 1 ;; esac
exit 0
`);
    chmodSync(join(dossier, 'bin/npm'), 0o755);
    const r = spawnSync('bash', [join(dossier, 'tests/lancer-tests.sh')], {
      encoding: 'utf8',
      timeout: DELAI_SCRIPTS_MS,
      env: { ...process.env, PATH: `${join(dossier, 'bin')}:${process.env.PATH}`, NPM_ECHEC: echecs },
    });
    return { r, appels: readFileSync(journal, 'utf8').trim().split('\n') };
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

const TOUS = ['server:test', 'client:test', 'client:run test:application'];
const PLAYWRIGHT = 'client (Playwright : application installable et hors connexion)';

describe('tests/lancer-tests.sh (story #261)', () => {
  it('tout au vert : les trois suites lancées dans l’ordre, code 0, aucune suite nommée', () => {
    const { r, appels } = lancer();
    expect(r.status).toBe(0);
    expect(appels).toEqual(TOUS);
    expect(r.stdout).toContain('Suite Vitest : tous les tests passent.');
    expect(r.stdout).not.toContain('SUITE EN ÉCHEC');
  });

  it('Playwright en échec dans l’image : code 1, suite nommée, suites Vitest quand même lancées', () => {
    const { r, appels } = lancer('client:run test:application');
    expect(r.status).toBe(1);
    expect(appels).toEqual(TOUS);
    expect(r.stdout.split('\n').filter((l) => l.startsWith('SUITE EN ÉCHEC'))).toEqual([`SUITE EN ÉCHEC : ${PLAYWRIGHT}`]);
  });

  it('serveur en échec : les suites suivantes sont toujours lancées, chaque échec nommé', () => {
    const { r, appels } = lancer('server:test client:run test:application');
    expect(r.status).toBe(1);
    expect(appels).toEqual(TOUS);
    expect(r.stdout.split('\n').filter((l) => l.startsWith('SUITE EN ÉCHEC'))).toEqual([
      'SUITE EN ÉCHEC : server (Vitest)',
      `SUITE EN ÉCHEC : ${PLAYWRIGHT}`,
    ]);
    expect(r.stderr).toContain('au moins un test échoue');
  });
});
