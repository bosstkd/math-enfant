// Commande unique « npm run test:docker » sur une copie neuve (poste WSL2 compris) : scripts en LF avec droit
// d'exécution, aucune variable obligatoire (fichier .env facultatif), healthcheck MongoDB 4.4.29 par le client « mongo ».
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { imageMongoFigee } from './versionMongo.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (chemin) => readFileSync(join(racine, chemin), 'utf8');
const git = (...args) => spawnSync('git', args, { cwd: racine, encoding: 'utf8' });
const enGit = git('rev-parse', '--is-inside-work-tree').stdout.trim() === 'true';

/** Scripts shell du dépôt (hors dépendances) : *.sh et crochets .githooks/. */
function scriptsShell() {
  const trouves = [];
  const parcourir = (dossier) => {
    for (const nom of readdirSync(dossier)) {
      if (['node_modules', '.git', 'dist', 'coverage'].includes(nom)) continue;
      const chemin = join(dossier, nom);
      if (statSync(chemin).isDirectory()) parcourir(chemin);
      else if (nom.endsWith('.sh') || relative(racine, dossier) === '.githooks') trouves.push(relative(racine, chemin));
    }
  };
  parcourir(racine);
  return trouves.sort();
}

describe('.gitattributes : scripts shell toujours en LF', () => {
  const regles = lire('.gitattributes').split('\n').map((l) => l.trim());

  it('contient « *.sh eol=lf » (et les crochets .githooks/)', () => {
    expect(regles).toContain('*.sh eol=lf');
    expect(regles).toContain('.githooks/* eol=lf');
    expect(regles).toContain('*.awk eol=lf');
    expect(lire('scripts/etats-compose.awk').includes('\r')).toBe(false);
  });

  // Hors dépôt Git (image tests/ : .git exclu par .dockerignore), « git check-attr » échoue : contrôle réservé au dépôt.
  it.skipIf(!enGit)('Git applique eol=lf au programme awk', () => {
    expect(git('check-attr', 'eol', '--', 'scripts/etats-compose.awk').stdout.trim()).toBe('scripts/etats-compose.awk: eol: lf');
  });

  it('aucun script shell ne contient de CRLF', () => {
    const scripts = scriptsShell();
    expect(scripts).toEqual(expect.arrayContaining(['scripts/tests-conteneurs.sh', 'tests/lancer-tests.sh', 'mongo/demarrer-mongo.sh', '.githooks/pre-push']));
    for (const f of scripts) expect(lire(f).includes('\r'), f).toBe(false);
  });

  it.skipIf(!enGit)('Git applique eol=lf à chaque script suivi, stocké en LF et exécutable (100755)', () => {
    const suivis = git('ls-files', '-s', '--', '*.sh', '.githooks/*').stdout.trim().split('\n').filter(Boolean);
    expect(suivis.length).toBeGreaterThan(5);
    for (const ligne of suivis) {
      const [mode, , , chemin] = ligne.split(/\s+/);
      expect(mode, chemin).toBe('100755');
      expect(git('check-attr', 'eol', '--', chemin).stdout.trim(), chemin).toBe(`${chemin}: eol: lf`);
      expect(git('ls-files', '--eol', '--', chemin).stdout, chemin).toMatch(/^i\/lf\s/);
    }
  });
});

// Clone réel fait comme sur un poste Windows/WSL2 configuré en core.autocrlf=true : les scripts doivent y rester
// en LF et s'exécuter sans « $'\r': command not found » (les autres fichiers texte, eux, passent bien en CRLF).
describe.skipIf(!enGit)('clone avec core.autocrlf=true : scripts exécutables sans \\r', () => {
  it('scripts en LF, syntaxe bash valide, exécution sans erreur liée à \\r', () => {
    const dossier = mkdtempSync(join(tmpdir(), 'lmej-autocrlf-'));
    try {
      const clone = spawnSync('git', ['-c', 'core.autocrlf=true', 'clone', '--quiet', '--config', 'core.autocrlf=true', racine, dossier], { encoding: 'utf8' });
      expect(clone.status, clone.stderr).toBe(0);
      const lireClone = (chemin) => readFileSync(join(dossier, chemin), 'utf8');
      expect(lireClone('README.md').includes('\r\n'), 'témoin : autocrlf actif sur les fichiers sans eol=lf').toBe(true);
      const scripts = spawnSync('git', ['ls-files', '--', '*.sh', '.githooks/*'], { cwd: dossier, encoding: 'utf8' }).stdout.trim().split('\n');
      expect(scripts.length).toBeGreaterThan(5);
      for (const chemin of scripts) {
        expect(lireClone(chemin).includes('\r'), chemin).toBe(false);
        const syntaxe = spawnSync('bash', ['-n', chemin], { cwd: dossier, encoding: 'utf8' });
        expect(syntaxe.status, `${chemin} : ${syntaxe.stderr}`).toBe(0);
      }
      // Exécution réelle (shebang, droit d'exécution) d'un script sans Docker : il répond « absent », pas une erreur \r.
      const r = spawnSync('./scripts/etat-docker.sh', [], { cwd: dossier, encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: dossier } });
      expect(`${r.stdout}${r.stderr}`).not.toMatch(/\r|command not found|commande introuvable/);
      expect(r.error).toBeUndefined();
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});

describe('docker-compose.test.yml : fonctionne sans fichier .env', () => {
  const contenu = lire('docker-compose.test.yml');
  const substitutions = [...contenu.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]);
  const exemple = Object.fromEntries(
    lire('.env.example').split('\n').flatMap((l) => {
      const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(l);
      return m ? [[m[1], m[2]]] : [];
    }),
  );

  it('chaque variable a sa valeur de test par défaut (forme VAR:-valeur_test)', () => {
    expect(substitutions.length).toBeGreaterThan(0);
    for (const s of substitutions) expect(s, s).toMatch(/^[A-Z_][A-Z0-9_]*:-\S+$/);
  });

  it('.env.example liste chaque variable avec cette même valeur de test, fictive (sans identifiants)', () => {
    for (const s of substitutions) {
      const [nom, defaut] = s.split(':-');
      expect(exemple[nom], nom).toBe(defaut);
      expect(defaut, nom).not.toMatch(/:\/\/[^/\s@]+@/);
    }
  });

  it('aucun env_file ni fichier de l’hôte requis (aucun volume monté)', () => {
    const services = parse(contenu).services;
    for (const [nom, s] of Object.entries(services)) {
      expect(s.env_file, nom).toBeUndefined();
      expect(s.volumes, nom).toBeUndefined();
    }
  });

  it('MongoDB 4.4.29 sondé par le client « mongo » --quiet, image figée', () => {
    const { mongo } = parse(contenu).services;
    expect(mongo.image).toBe(imageMongoFigee());
    expect(mongo.healthcheck.test).toEqual(['CMD', 'mongo', '--quiet', '--eval', "db.adminCommand('ping')"]);
  });

  it('lanceurs invoqués par bash (droit d’exécution perdu sans effet)', () => {
    expect(JSON.parse(lire('package.json')).scripts['test:docker']).toBe('bash scripts/tests-conteneurs.sh');
    expect(lire('tests/Dockerfile')).toMatch(/^CMD \["bash", "tests\/lancer-tests\.sh"\]$/m);
  });
});
