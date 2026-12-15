// Publication sur GitHub : le dépôt suivi contient tout le projet, rien de local ni de secret, et un remote sans identifiants.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const git = (...args) => execFileSync('git', args, { cwd: racine, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function estDepotGit() {
  try {
    return realpathSync(git('rev-parse', '--show-toplevel')) === realpathSync(racine);
  } catch {
    return false;
  }
}

const FICHIERS_ATTENDUS = [
  'README.md',
  '.gitignore',
  '.env.example',
  'docker-compose.yml',
  'docker-compose.devpilot.yml',
  'docker-compose.test.yml',
  'package.json',
  'tests/Dockerfile',
  'tests/lancer-tests.sh',
  'devpilot-verify.sh',
  '.github/workflows/ci.yml',
  'client/package.json',
  'client/package-lock.json',
  'client/vite.config.js',
  'client/Dockerfile',
  'client/nginx.conf',
  'client/index.html',
  'client/src/main.jsx',
  'client/test/setup.js',
  'server/package.json',
  'server/package-lock.json',
  'server/Dockerfile',
  'server/src/app.js',
  'partage/package.json',
  'partage/referentiel.js',
  '.dockerignore',
  'server/src/index.js',
];

const CHEMINS_INTERDITS = [
  ['fichier .env', /(^|\/)\.env(\.(?!example$)[^/]*)?$/],
  ['dépendances', /(^|\/)node_modules\//],
  ['dossier de build', /(^|\/)(dist|build|coverage|target|\.vite)\//],
  ['données MongoDB', /^(data|mongo-data)\/|\.(wt|bson)$|(^|\/)mongod\.lock$/],
  ['cache Python', /(^|\/)__pycache__\//],
];

/** Vrai si l'URL d'un remote embarque des identifiants (utilisateur, mot de passe ou jeton). */
const urlAvecIdentifiants = (url) => /^[a-z+]+:\/\/[^/]*@/i.test(url) || /\bgh[pousr]_[A-Za-z0-9]{20,}/.test(url) || /github_pat_/.test(url);

describe('règles de contrôle', () => {
  it('reconnaissent les chemins interdits', () => {
    const interdit = (f) => CHEMINS_INTERDITS.some(([, m]) => m.test(f));
    for (const f of ['.env', 'server/.env', '.env.local', 'client/node_modules/x/index.js', 'client/dist/index.html', 'data/db/collection-0.wt', 'mongo-data/x', 'server/__pycache__/a.pyc']) {
      expect(interdit(f), f).toBe(true);
    }
    for (const f of ['.env.example', 'client/src/data/operations.js', 'server/src/app.js', 'README.md']) expect(interdit(f), f).toBe(false);
  });

  it('détectent un jeton ou des identifiants dans une URL de remote', () => {
    expect(urlAvecIdentifiants('https://github.com/bosstkd/math-enfant.git')).toBe(false);
    expect(urlAvecIdentifiants('git@github.com:bosstkd/math-enfant.git')).toBe(false);
    expect(urlAvecIdentifiants(`https://${'ghp_'}${'a'.repeat(36)}@github.com/bosstkd/math-enfant.git`)).toBe(true);
    expect(urlAvecIdentifiants(['https://utilisateur', 'motdepasse@github.com/bosstkd/math-enfant.git'].join(':'))).toBe(true);
  });
});

describe.skipIf(!estDepotGit())('dépôt Git publié', () => {
  const suivis = estDepotGit() ? git('ls-files', '-z').split('\0').filter(Boolean) : [];

  it('suit tout le projet (front, back, Compose, tests, CI, docs), pas seulement le README', () => {
    expect(suivis).toEqual(expect.arrayContaining(FICHIERS_ATTENDUS));
    expect(suivis.some((f) => f.startsWith('client/src/'))).toBe(true);
    expect(suivis.some((f) => f.startsWith('server/test/'))).toBe(true);
    expect(suivis.some((f) => f.startsWith('docs/'))).toBe(true);
  });

  it('ne suit ni .env, ni node_modules, ni build, ni données MongoDB', () => {
    const trouves = suivis.flatMap((f) => CHEMINS_INTERDITS.filter(([, m]) => m.test(f)).map(([libelle]) => `${f} : ${libelle}`));
    expect(trouves).toEqual([]);
  });

  it('aucun fichier suivi n’est exclu par le .gitignore (règle trop large)', () => {
    expect(git('ls-files', '-ci', '--exclude-standard')).toBe('');
  });

  it('aucun remote ne contient de jeton ni d’identifiants dans son URL', () => {
    const urls = git('remote', '-v').split('\n').filter(Boolean).map((l) => l.split(/\s+/)[1]);
    for (const url of urls) expect(urlAvecIdentifiants(url), 'URL de remote avec identifiants').toBe(false);
  });

  it('origin, s’il est défini, pointe vers le dépôt GitHub du projet', () => {
    let origin = '';
    try {
      origin = git('remote', 'get-url', 'origin');
    } catch {
      return;
    }
    if (/github\.com/.test(origin)) expect(origin).toMatch(/github\.com[/:]bosstkd\/math-enfant(\.git)?$/);
  });
});
