// Hygiène du dépôt avant publication : aucun secret en dur, fichiers sensibles exclus, configuration documentée.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lireRacine = (chemin) => readFileSync(join(racine, chemin), 'utf8');

const DOSSIERS_IGNORES = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage']);
const DOSSIERS_IGNORES_RACINE = new Set(['data', 'mongo-data']);
const EXTENSIONS = /\.(js|jsx|mjs|cjs|json|ya?ml|conf|sh|md|html|css|example)$|Dockerfile$|^\.[a-z]+ignore$/;

function fichiersDuProjet(dossier = racine) {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) {
      const ignore = DOSSIERS_IGNORES.has(nom) || (dossier === racine && DOSSIERS_IGNORES_RACINE.has(nom));
      return ignore ? [] : fichiersDuProjet(chemin);
    }
    return EXTENSIONS.test(nom) && nom !== 'package-lock.json' ? [chemin] : [];
  });
}

function variablesExemple() {
  const lignes = lireRacine('.env.example').split('\n');
  return lignes.flatMap((ligne, i) => {
    const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(ligne);
    return m ? [{ nom: m[1], valeur: m[2], commentaire: lignes[i - 1] ?? '' }] : [];
  });
}

describe('.gitignore racine', () => {
  const regles = lireRacine('.gitignore').split('\n').map((l) => l.trim());
  it.each(['node_modules/', 'dist/', 'build/', 'coverage/', '.env', '.env.*', '!.env.example', '/data/', '/mongo-data/'])(
    'contient %s',
    (regle) => expect(regles).toContain(regle),
  );
});

describe('.dockerignore', () => {
  it('racine (contexte de build des deux images) : exclut les .env, dépendances et .git', () => {
    const regles = lireRacine('.dockerignore').split('\n');
    for (const r of ['.env', '.env.*', '**/.env', '**/.env.*', '**/node_modules', '.git']) expect(regles).toContain(r);
  });
});

describe('.env.example', () => {
  const variables = variablesExemple();
  const noms = variables.map((v) => v.nom);

  it('chaque variable est précédée d’un commentaire', () => {
    for (const v of variables) expect(v.commentaire, v.nom).toMatch(/^#/);
  });

  it('ne contient aucune vraie valeur de mot de passe ou de jeton', () => {
    for (const v of variables.filter((x) => /PASSWORD|SECRET|TOKEN|KEY/.test(x.nom))) expect(v.valeur, v.nom).toBe('');
    for (const v of variables) expect(v.valeur, v.nom).not.toMatch(/:\/\/[^/\s:@]+:[^/\s@]+@/);
  });

  it('liste aussi les variables lues par les tests (tests conteneurisés)', () => {
    for (const nom of ['MONGODB_URI_TEST', 'MONGO_OBLIGATOIRE', 'MONGO_VERSION_OBLIGATOIRE', 'URL_API_TEST', 'URL_FRONT_TEST']) {
      expect(noms, nom).toContain(nom);
    }
  });

  it('liste chaque variable lue par le serveur et le client', () => {
    const lues = new Set();
    for (const f of fichiersDuProjet().filter((c) => /\.(m?js|jsx)$/.test(c) && !/(^|\/)test\//.test(relative(racine, c)))) {
      for (const m of readFileSync(f, 'utf8').matchAll(/process\.env\.([A-Z_][A-Z0-9_]*)/g)) lues.add(m[1]);
      for (const m of readFileSync(f, 'utf8').matchAll(/import\.meta\.env\.(VITE_[A-Z0-9_]*)/g)) lues.add(m[1]);
    }
    expect([...lues].sort()).toEqual(expect.arrayContaining(['BASE_HREF', 'MONGODB_URI', 'PORT']));
    for (const nom of lues) expect(noms, nom).toContain(nom);
  });

  it.each(['docker-compose.yml', 'docker-compose.devpilot.yml', 'docker-compose.test.yml'])('liste chaque variable de %s', (fichier) => {
    for (const m of lireRacine(fichier).matchAll(/\$\{([A-Z_][A-Z0-9_]*)/g)) expect(noms, m[1]).toContain(m[1]);
  });
});

describe('docker compose', () => {
  it.each(['docker-compose.yml', 'docker-compose.devpilot.yml', 'docker-compose.test.yml'])('%s : valeurs sensibles lues depuis l’environnement', (fichier) => {
    const contenu = lireRacine(fichier);
    expect(contenu).not.toMatch(/:\/\/[^/\s:@]+:[^/\s@]+@/);
    for (const m of contenu.matchAll(/^\s*([A-Z_]*(?:PASSWORD|USERNAME|SECRET|TOKEN|KEY|URI)[A-Z_]*):\s*(.*)$/gm)) {
      // *_FILE : chemin du fichier de secret (généré dans le volume nommé secrets-mongo), jamais sa valeur
      if (m[1].endsWith('_FILE')) {
        expect(m[2], m[1]).toMatch(/^\/secrets\/[\w-]+$/);
        continue;
      }
      expect(m[2], m[1]).toMatch(/^\$\{[A-Z_]+(:-[^}]*)?\}$/);
      expect(m[2], m[1]).not.toMatch(/(PASSWORD|SECRET|TOKEN|KEY)[^:]*:-[^}]/);
    }
  });

  it.each(['docker-compose.yml', 'docker-compose.devpilot.yml'])('%s : données MongoDB dans un volume nommé', (fichier) => {
    const contenu = lireRacine(fichier);
    expect(contenu).toMatch(/^\s*- donnees-mongo:\/data\/db\s*$/m);
    expect(contenu).toMatch(/^volumes:\s*\n\s+donnees-mongo:/m);
    expect(contenu).not.toMatch(/^\s*- \.{0,2}\/[^:]*:\/data\/db/m);
  });
});

describe('fichiers du projet', () => {
  const MOTIFS = [
    ['chaîne de connexion avec identifiants', /\b[a-z+]+:\/\/[^/\s:@<>"'`]+:[^/\s@<>"'`]+@/i],
    ['clé privée', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ['jeton GitHub', /\bgh[pousr]_[A-Za-z0-9]{36}\b/],
    ['clé AWS', /\bAKIA[0-9A-Z]{16}\b/],
    ['mot de passe en dur', /\b(password|passwd|mot_de_passe)\s*[:=]\s*['"][^'"\s]{4,}['"]/i],
  ];

  it('ne contiennent aucun secret en dur', () => {
    const trouves = [];
    for (const f of fichiersDuProjet()) {
      if (f.endsWith('secrets.test.js')) continue;
      const contenu = readFileSync(f, 'utf8');
      for (const [libelle, motif] of MOTIFS) if (motif.test(contenu)) trouves.push(`${relative(racine, f)} : ${libelle}`);
    }
    expect(trouves).toEqual([]);
  });

  it('aucun fichier .env réel n’est présent hors .env.example', () => {
    const envs = fichiersDuProjet().map((f) => relative(racine, f)).filter((f) => /(^|\/)\.env(\.|$)/.test(f));
    expect(envs.every((f) => f.endsWith('.env.example'))).toBe(true);
  });
});

describe('.gitleaksignore : seulement des valeurs fictives de tests, déjà retirées', () => {
  const enGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: racine, encoding: 'utf8' }).stdout?.trim() === 'true';
  const empreintes = lireRacine('.gitleaksignore').split('\n').filter((l) => l.trim() && !l.startsWith('#'));

  it('chaque empreinte vise un fichier de test (commit:fichier:règle:ligne)', () => {
    expect(empreintes.length).toBeGreaterThan(0);
    for (const e of empreintes) expect(e).toMatch(/^[0-9a-f]{40}:(server|client)\/test\/[^:]+:[a-z0-9-]+:\d+$/);
  });

  it.skipIf(!enGit)('la ligne ignorée contient une valeur « fictive » et a disparu du fichier actuel', () => {
    for (const e of empreintes) {
      const [commit, fichier, , ligne] = e.split(':');
      const r = spawnSync('git', ['show', `${commit}:${fichier}`], { cwd: racine, encoding: 'utf8' });
      if (r.status !== 0) continue; // commit absent d'un clone partiel : vérifié par la CI (historique complet)
      const texte = r.stdout.split('\n')[Number(ligne) - 1];
      const valeur = /'([^']*fictiv[^']*)'/.exec(texte)?.[1];
      expect(valeur, e).toBeDefined();
      expect(lireRacine(fichier), e).not.toContain(valeur);
    }
  });
});
