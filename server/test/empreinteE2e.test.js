// Cache local des résultats Playwright (scripts/empreinte-e2e.mjs + devpilot-verify.sh) : la suite d'un navigateur
// n'est sautée que si TOUTES ses entrées sont identiques à celles d'une suite déjà passée au vert.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { ENTREES, VARIABLES_IGNOREES, empreinteE2e, fichiersE2e } from '../../scripts/empreinte-e2e.mjs';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const temporaires = [];
afterEach(() => { while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true }); });
const sansGlobal = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

/** Petit dépôt Git : fichiers e2e, fichier sans effet, fichier ignoré. */
function depot() {
  const d = mkdtempSync(join(tmpdir(), 'empreinte-e2e-'));
  temporaires.push(d);
  execFileSync('git', ['init', '-q', d], { env: sansGlobal });
  const ecrire = (f, contenu) => { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), contenu); };
  ecrire('.gitignore', 'client/dist/\nnode_modules/\n');
  ecrire('client/src/App.jsx', 'app');
  ecrire('client/e2e/parcours.e2e.js', 'e2e');
  ecrire('partage/niveaux.js', 'niveaux');
  ecrire('server/src/app.js', 'api');
  ecrire('docs/README.md', 'doc');
  ecrire('client/dist/index.html', 'build');
  ecrire('client/node_modules/x/index.js', 'dep');
  return { d, ecrire };
}
const ENV = { PATH: process.env.PATH, E2E_PARTIE: '' };

describe('empreinteE2e', () => {
  it('fichiers pris en compte : sources et tests e2e ; ni docs, ni build, ni dépendances', () => {
    const { d } = depot();
    expect(fichiersE2e(d)).toEqual(['client/e2e/parcours.e2e.js', 'client/src/App.jsx', 'partage/niveaux.js', 'server/src/app.js']);
  });

  it('stable ; change avec une source, un test e2e, le navigateur, la version de Node ou une variable E2E_*', () => {
    const { d, ecrire } = depot();
    const base = empreinteE2e({ racine: d, navigateur: 'chromium', env: ENV });
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(empreinteE2e({ racine: d, navigateur: 'chromium', env: ENV })).toBe(base);
    expect(empreinteE2e({ racine: d, navigateur: 'firefox', env: ENV })).not.toBe(base);
    expect(empreinteE2e({ racine: d, navigateur: 'chromium', env: ENV, versionNode: 'v0.0.0' })).not.toBe(base);
    expect(empreinteE2e({ racine: d, navigateur: 'chromium', env: { ...ENV, E2E_PARTIE: '1/2' } })).not.toBe(base);
    expect(empreinteE2e({ racine: d, navigateur: 'chromium', env: { ...ENV, BASE_HREF: '/x/' } })).not.toBe(base);
    for (const ignoree of VARIABLES_IGNOREES) {
      expect(empreinteE2e({ racine: d, navigateur: 'chromium', env: { ...ENV, [ignoree]: '7' } }), ignoree).toBe(base);
    }
    ecrire('docs/README.md', 'autre doc');
    ecrire('client/dist/index.html', 'autre build');
    expect(empreinteE2e({ racine: d, navigateur: 'chromium', env: ENV })).toBe(base);
    ecrire('client/e2e/parcours.e2e.js', 'e2e modifié');
    const apresTest = empreinteE2e({ racine: d, navigateur: 'chromium', env: ENV });
    expect(apresTest).not.toBe(base);
    ecrire('partage/niveaux.js', 'règle modifiée');
    expect(empreinteE2e({ racine: d, navigateur: 'chromium', env: ENV })).not.toBe(apresTest);
  });

  it('nouveau fichier non suivi (pas encore commité) pris en compte', () => {
    const { d, ecrire } = depot();
    const avant = empreinteE2e({ racine: d, navigateur: 'webkit', env: ENV });
    ecrire('client/src/Nouveau.jsx', 'nouveau');
    expect(empreinteE2e({ racine: d, navigateur: 'webkit', env: ENV })).not.toBe(avant);
  });

  it('entrées du dépôt réel : client, partage, serveur et préparation des navigateurs', () => {
    expect(ENTREES).toEqual(expect.arrayContaining(['client/', 'partage/', 'server/src/', 'server/e2e/', 'server/package-lock.json', 'scripts/preparer-navigateur.sh']));
    expect(VARIABLES_IGNOREES).not.toContain('E2E_PARTIE');
  });
});

describe('devpilot-verify.sh : navigateur déjà vérifié avec les mêmes entrées sauté, marqueur après une suite au vert', () => {
  const verif = readFileSync(join(racine, 'devpilot-verify.sh'), 'utf8');
  it('empreinte calculée par navigateur, E2E_CACHE=0 pour tout rejouer, marqueurs écrits après npm run test:e2e', () => {
    expect(verif).toContain('empreinte=$(node scripts/empreinte-e2e.mjs "$navigateur")');
    expect(verif).toContain('[ "${E2E_CACHE:-1}" != 0 ] && [ -f "$cache_e2e/$navigateur-$empreinte" ]');
    const suite = verif.indexOf('npm run test:e2e)');
    expect(suite).toBeGreaterThan(0);
    expect(verif.indexOf('touch "$cache_e2e/$navigateur-${empreintes[$navigateur]}"')).toBeGreaterThan(suite);
  });

  it('la CI n’utilise pas ce cache', () => {
    expect(readFileSync(join(racine, '.github/workflows/ci.yml'), 'utf8')).not.toContain('empreinte-e2e');
  });
});
