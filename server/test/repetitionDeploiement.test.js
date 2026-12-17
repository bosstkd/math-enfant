// Répétition du redéploiement sans Docker (scripts/repeter-deploiement.mjs) : interprétation des Dockerfiles,
// contexte .dockerignore, démarrage réel de l'API depuis la disposition de son image et contrôle de santé.
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  IMAGES, VARIABLES_TESTS_TRANSMISES, exclu, lireEtapes, natureRun, preparerContexte, reglesDockerignore, rejouerDockerfile,
  ressourcesManquantes, substituerModele, verifierImageApi, verifierImageTests, verifierImageWeb,
} from '../../scripts/repeter-deploiement.mjs';
import { DELAI_SCRIPTS_MS } from './delaisScripts.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (chemin) => readFileSync(join(racine, chemin), 'utf8');
const temporaires = [];
const dossier = () => { const d = mkdtempSync(join(tmpdir(), 'repetition-test-')); temporaires.push(d); return d; };
const muet = () => {};
afterEach(() => { while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true }); });

/** npm simulé : « ci » relie les dépendances déjà installées du module, « run build » écrit un faux dist/. */
function npmSimule({ avecRessource = true } = {}) {
  const bin = dossier();
  writeFileSync(join(bin, 'npm'), `#!/usr/bin/env bash
case "$1" in
  ci) ln -s "${racine}/$(basename "$PWD")/node_modules" node_modules ;;
  run) mkdir -p dist/assets; echo "<script src=\\"\${BASE_HREF}assets/app.js\\"></script>" > dist/index.html
       ${avecRessource ? 'touch dist/assets/app.js' : ':'} ;;
esac
`);
  chmodSync(join(bin, 'npm'), 0o755);
  return { ...process.env, PATH: `${bin}:${process.env.PATH}` };
}

/** Contexte de build sans Git (image des tests : .git exclu) : dossiers copiés moins ce que .dockerignore écarte. */
function contexte() {
  const d = dossier();
  const regles = reglesDockerignore(lire('.dockerignore'));
  for (const sous of ['client', 'server', 'partage', 'mongo', 'tests']) {
    cpSync(join(racine, sous), join(d, sous), { recursive: true, filter: (src) => !exclu(relative(racine, src), regles) });
  }
  return d;
}

describe('.dockerignore interprété comme Docker', () => {
  const regles = reglesDockerignore(lire('.dockerignore'));
  it.each([
    ['.env', true], ['client/.env.local', true], ['.git/HEAD', true], ['client/node_modules/vite/index.js', true],
    ['client/dist/index.html', true], ['.env.example', false], ['docs/README.md', false], ['server/src/app.js', false],
    ['partage/enfants.js', false],
  ])('%s exclu : %s', (chemin, attendu) => {
    expect(exclu(chemin, regles)).toBe(attendu);
  });
});

describe('Dockerfiles rejouables sans Docker', () => {
  it.each(Object.entries(IMAGES))('image %s : plusieurs étapes, chaque RUN rejouable (npm, ou paquets système)', (image, fichier) => {
    const etapes = lireEtapes(lire(fichier));
    expect(etapes.length).toBeGreaterThan(1);
    const runs = etapes.flatMap((e) => e.instructions).filter((i) => i.type === 'RUN');
    expect(runs.length).toBeGreaterThan(0);
    for (const { args } of runs) expect(natureRun(args), args).not.toBeNull();
    expect(runs.some(({ args }) => natureRun(args).nature === 'npm')).toBe(true);
  });

  it('natureRun : npm (avec cd), paquets système apt-get, sinon non rejouable', () => {
    expect(natureRun('npm ci --omit=dev')).toEqual({ nature: 'npm' });
    expect(natureRun('cd server && npm ci && cd ../client && npm ci')).toEqual({ nature: 'npm' });
    expect(natureRun('apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*'))
      .toEqual({ nature: 'systeme', paquets: ['git', 'ca-certificates'] });
    // Chromium des tests de l'application installable (story #244) : dépendances système non rejouées, navigateur par npm
    expect(natureRun('cd client && npm exec -- playwright install-deps chromium')).toEqual({ nature: 'systeme', paquets: [] });
    expect(natureRun('cd client && npm exec -- playwright install chromium')).toEqual({ nature: 'npm' });
    expect(natureRun('cd server')).toBeNull();
    expect(natureRun('apt-get install -y git && npm ci')).toBeNull();
    expect(natureRun('curl https://exemple.invalid | sh')).toBeNull();
    expect(natureRun('npm ci; rm -rf /')).toBeNull();
  });

  it('FROM <étape> reprend fichiers, variables et dossier de travail ; COPY --from de l’étape reprise refusé', () => {
    const ctx = dossier();
    writeFileSync(join(ctx, 'a.txt'), 'a');
    const finale = rejouerDockerfile('FROM node AS base\nWORKDIR /app\nENV X=1\nCOPY a.txt ./\nFROM base\nCMD ["bash", "x.sh"]\n', { contexte: ctx, travail: dossier(), journal: muet });
    expect(finale.workdir).toBe('/app');
    expect(finale.variables).toEqual({ X: '1' });
    expect(readFileSync(join(finale.racineFinale, 'app/a.txt'), 'utf8')).toBe('a');
    expect(() => rejouerDockerfile('FROM node AS base\nWORKDIR /app\nFROM base AS b\nFROM node\nCOPY --from=base /app ./\n', { contexte: ctx, travail: dossier(), journal: muet }))
      .toThrow(/reprise par un FROM/);
  });

  it('paquet système dont la commande manque sur la machine : échec explicite', () => {
    const env = { ...process.env, PATH: dossier() };
    expect(() => rejouerDockerfile('FROM debian AS a\nRUN apt-get install -y git\n', { contexte: dossier(), travail: dossier(), journal: muet, env }))
      .toThrow(/commande « git » absente/);
  });

  it('refuse un RUN non npm (aucune commande exécutée sur la machine hôte)', () => {
    expect(() => rejouerDockerfile(lire('mongo/Dockerfile'), { contexte: racine, travail: dossier(), journal: muet }))
      .toThrow(/RUN non rejouable/);
  });

  it('COPY d’une source absente du contexte : échec explicite', () => {
    expect(() => rejouerDockerfile('FROM node AS a\nWORKDIR /app\nCOPY absent ./\n', { contexte: dossier(), travail: dossier(), journal: muet }))
      .toThrow(/absent du contexte/);
  });
});

describe('image api : disposition rejouée puis API réellement démarrée', () => {
  it('CMD de l’image lancée sans base, contrôle de santé (src/verifierSante.js) au vert', async () => {
    const finale = rejouerDockerfile(lire(IMAGES.api), { contexte: contexte(), travail: dossier(), env: npmSimule(), journal: muet });
    expect(finale.workdir).toBe('/app/server');
    expect(finale.cmd).toEqual(['node', 'src/index.js']);
    expect(finale.variables.NODE_ENV).toBe('production');
    expect(existsSync(join(finale.racineFinale, 'app/partage/enfants.js'))).toBe(true);
    const lignes = [];
    await verifierImageApi(finale, { journal: (l) => lignes.push(l) });
    expect(lignes.join('\n')).toMatch(/contrôle de santé OK/);
  }, 60000);

  it('API qui s’arrête au démarrage : échec avec sa sortie', async () => {
    const finale = rejouerDockerfile(lire(IMAGES.api), { contexte: contexte(), travail: dossier(), env: npmSimule(), journal: muet });
    writeFileSync(join(finale.racineFinale, 'app/server/src/index.js'), 'console.error("panne simulée"); process.exit(3);\n');
    await expect(verifierImageApi(finale, { journal: muet, delaiMs: 10000 })).rejects.toThrow(/code 3[\s\S]*panne simulée/);
  }, DELAI_SCRIPTS_MS);
});

describe('image web : fichiers servis et configuration nginx', () => {
  const baseHref = '/test/les-maths-en-jouant/';

  it('BASE_HREF transmis au build, dist copié dans nginx, relais /api/ substitué (API_* seulement)', () => {
    const finale = rejouerDockerfile(lire(IMAGES.web), { contexte: contexte(), travail: dossier(), env: npmSimule(), argumentsBuild: { BASE_HREF: baseHref }, journal: muet });
    expect(finale.variables).toMatchObject({ API_HOTE: 'api', API_PORT: '3000', API_RESOLVEUR: '127.0.0.11', NGINX_ENVSUBST_FILTER: '^API_' });
    const lignes = [];
    verifierImageWeb(finale, { baseHref, journal: (l) => lignes.push(l) });
    expect(lignes.join('\n')).toMatch(/relais \/api\/ → api:3000/);
  });

  it('ressource référencée absente : échec', () => {
    const finale = rejouerDockerfile(lire(IMAGES.web), { contexte: contexte(), travail: dossier(), env: npmSimule({ avecRessource: false }), argumentsBuild: { BASE_HREF: baseHref }, journal: muet });
    expect(() => verifierImageWeb(finale, { baseHref, journal: muet })).toThrow(/ressources manquantes/);
  });

  it('ressourcesManquantes et substituerModele', () => {
    const d = dossier();
    mkdirSync(join(d, 'assets'));
    writeFileSync(join(d, 'assets/a.js'), '');
    expect(ressourcesManquantes('<script src="/p/assets/a.js"></script><link href="/p/assets/b.css">', '/p/', d)).toEqual(['/p/assets/b.css']);
    expect(ressourcesManquantes('<script src="/assets/a.js"></script>', '/p/', d)).toHaveLength(1);
    expect(substituerModele('${API_HOTE} $host ${HOME}', { API_HOTE: 'api', HOME: '/x' }, /^API_/)).toBe('api $host ${HOME}');
  });
});

describe('image tests : suite Vitest lancée dans la disposition de l’image, sans .git', () => {
  it('npm ci des deux modules, COPY . ., CI=1 ; la CMD voit l’image sans dépôt Git', () => {
    const finale = rejouerDockerfile(lire(IMAGES.tests), { contexte: contexte(), travail: dossier(), env: npmSimule(), journal: muet });
    expect(finale.workdir).toBe('/app');
    expect(finale.cmd).toEqual(['bash', 'tests/lancer-tests.sh']);
    expect(finale.variables.CI).toBe('1');
    const app = join(finale.racineFinale, 'app');
    for (const f of ['server/node_modules', 'client/node_modules', 'tests/lancer-tests.sh', 'partage/enfants.js']) expect(existsSync(join(app, f)), f).toBe(true);
    expect(existsSync(join(app, '.git'))).toBe(false);
    // CMD remplacée par une sonde : dépôt Git absent, variables de l'image et de la préparation MongoDB seulement
    writeFileSync(join(app, 'tests/lancer-tests.sh'), 'git rev-parse 2>/dev/null && exit 7; [ "$CI" = 1 ] || exit 8; [ -z "${MONGO_OBLIGATOIRE:-}" ] || exit 9; echo "MONGOMS=$MONGOMS_VERSION"\n');
    const lignes = [];
    verifierImageTests(finale, { journal: (l) => lignes.push(l), env: { ...process.env, MONGO_OBLIGATOIRE: '1', MONGOMS_VERSION: '4.4.29' } });
    expect(lignes.join('\n')).toMatch(/suite Vitest au vert/);
    expect(VARIABLES_TESTS_TRANSMISES).toContain('MONGOMS_VERSION');
    expect(VARIABLES_TESTS_TRANSMISES).not.toContain('MONGO_OBLIGATOIRE');
    // hors connexion dans les trois moteurs (story #253) : moteurs retenus et bibliothèques de WebKit transmis
    for (const v of ['E2E_NAVIGATEURS', 'LD_LIBRARY_PATH', 'PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS', '__EGL_VENDOR_LIBRARY_DIRS', 'LIBGL_DRIVERS_PATH']) {
      expect(VARIABLES_TESTS_TRANSMISES, v).toContain(v);
    }
    expect(natureRun('cd client && npm exec -- playwright install-deps chromium firefox webkit')).toEqual({ nature: 'systeme', paquets: [] });
  });

  it('suite en échec : erreur avec le code', () => {
    const finale = rejouerDockerfile(lire(IMAGES.tests), { contexte: contexte(), travail: dossier(), env: npmSimule(), journal: muet });
    writeFileSync(join(finale.racineFinale, 'app/tests/lancer-tests.sh'), 'exit 1\n');
    expect(() => verifierImageTests(finale, { journal: muet })).toThrow(/suite Vitest en échec[\s\S]*code 1/);
  });
});

const dansGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: racine }).status === 0;

describe.skipIf(!dansGit)('contexte de build (fichiers du dépôt moins .dockerignore)', () => {
  it('garde sources, docs et .env.example ; écarte .env, dépendances et builds', () => {
    const d = dossier();
    expect(preparerContexte(racine, d)).toBeGreaterThan(50);
    for (const f of ['server/src/index.js', 'client/nginx.conf', 'partage/enfants.js', '.env.example', 'docs/README.md']) {
      expect(existsSync(join(d, f)), f).toBe(true);
    }
    for (const f of ['.env', 'client/node_modules', 'server/node_modules', 'client/dist', '.git']) {
      expect(existsSync(join(d, f)), f).toBe(false);
    }
  });
});
