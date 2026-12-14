// Hygiène du dépôt avant publication : aucun secret en dur, fichiers sensibles exclus, configuration documentée.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FORMATS_JETONS, jetonFictif, jetonsLitteraux } from './jetonsFictifs.js';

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

  // Exception gitleaks limitée à generic-api-key : un jeton au format précis n'est jamais couvert par le marqueur,
  // il s'assemble à l'exécution (jetonFictif). Contrôle sans binaire, sur TOUS les fichiers (tests compris).
  it('aucun jeton au format précis écrit en littéral (même dans les tests : à assembler à l’exécution)', () => {
    const trouves = fichiersDuProjet().flatMap((f) =>
      jetonsLitteraux(readFileSync(f, 'utf8')).map((regle) => `${relative(racine, f)} : ${regle}`));
    expect(trouves).toEqual([]);
  });

  it('aucun fichier .env réel n’est présent hors .env.example', () => {
    const envs = fichiersDuProjet().map((f) => relative(racine, f)).filter((f) => /(^|\/)\.env(\.|$)/.test(f));
    expect(envs.every((f) => f.endsWith('.env.example'))).toBe(true);
  });
});

describe('gitleaks : faux positifs des tests ignorés par un marqueur, jamais par empreinte de commit', () => {
  const MARQUEUR = 'valeur-fictive-';
  const config = lireRacine('.gitleaks.toml');
  const version = /^VERSION_GITLEAKS=(\S+)$/m.exec(lireRacine('scripts/gitleaks.sh'))[1];
  /** gitleaks du PATH, sinon celui que scripts/gitleaks.sh a mis en cache ; null si absent (conteneur sans Internet). */
  const binaire = (() => {
    if (spawnSync('gitleaks', ['version'], { encoding: 'utf8' }).status === 0) return 'gitleaks';
    const cache = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'maths-en-jouant', `gitleaks-${version}`, 'gitleaks');
    return existsSync(cache) ? cache : null;
  })();

  it('aucune liste d’empreintes (.gitleaksignore) : rien ne dépend d’un commit', () => {
    expect(existsSync(join(racine, '.gitleaksignore'))).toBe(false);
    expect(config).not.toMatch(/^\s*(commits|stopwords)\s*=/m);
    expect(lireRacine('scripts/gitleaks.sh')).not.toMatch(/--gitleaks-ignore-path|--baseline-path/);
  });

  it('.gitleaks.toml : règles par défaut + une seule exception, chemin de test ET valeur marquée', () => {
    const q = "'''";
    expect(config).toMatch(/^\[extend\]\s*\nuseDefault = true$/m);
    expect(config.match(/^\[\[[a-z.]*allowlists\]\]$/gm)).toEqual(['[[rules.allowlists]]']);
    expect(config).toMatch(/^\[\[rules\]\]\nid = "generic-api-key"$/m);
    expect(config).toMatch(/^condition = "AND"$/m);
    expect(config).toContain(`paths = [${q}(^|/)(server|client)/test/${q}]`);
    expect(config).toMatch(/^regexTarget = "secret"$/m);
    expect(config).toContain(`regexes = [${q}^${MARQUEUR}[a-z0-9-]+$${q}]`);
  });

  it('le marqueur n’apparaît comme valeur que dans les dossiers de tests', () => {
    const valeur = new RegExp(`${MARQUEUR}[a-z0-9]`);
    const hors = fichiersDuProjet().map((f) => relative(racine, f))
      .filter((f) => !/^(server|client)\/test\//.test(f) && valeur.test(lireRacine(f)));
    expect(hors).toEqual([]);
  });

  it('jetons au format précis : exemples assemblés à l’exécution, jamais couverts par le marqueur', () => {
    const marqueur = new RegExp(/regexes = \['''(.*)'''\]/.exec(config)[1]);
    expect(FORMATS_JETONS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(FORMATS_JETONS.map((f) => f.regle)).size).toBe(FORMATS_JETONS.length);
    for (const { regle, motif } of FORMATS_JETONS) {
      const jeton = jetonFictif(regle);
      expect(regle).not.toBe('generic-api-key');
      expect(motif.test(jeton), regle).toBe(true);
      expect(jetonsLitteraux(jeton), regle).toContain(regle);
      expect(marqueur.test(jeton), regle).toBe(false);
      expect(marqueur.test(`${MARQUEUR}${jeton}`), regle).toBe(false);
    }
    expect(() => jetonFictif('generic-api-key')).toThrow(/sans exemple/);
    expect(jetonsLitteraux(`${MARQUEUR}abc-123`)).toEqual([]);
  });

  describe.skipIf(!binaire)('vrai gitleaks avec la configuration du projet', () => {
    // Vrai binaire lancé (deux fois pour l'historique) : > 5 s quand la suite occupe tous les cœurs.
    const DELAI_GITLEAKS_MS = 60_000;
    // Valeur non marquée assemblée à l'exécution : jamais écrite telle quelle dans ce fichier.
    const autre = ['k8Jd93hF', 'q0pLz7Xw'].join('');
    const ligne = (valeur) => `      env: { MONGO_INITDB_ROOT_USERNAME: 'compte', MONGO_INITDB_ROOT_PASSWORD: '${valeur}' },\n`;
    /** Résultats bruts de gitleaks (configuration du projet) sur ces fichiers écrits dans un dossier temporaire. */
    function detecter(fichiers) {
      const d = mkdtempSync(join(tmpdir(), 'maths-gitleaks-'));
      try {
        for (const [chemin, contenu] of Object.entries(fichiers)) {
          mkdirSync(join(d, dirname(chemin)), { recursive: true });
          writeFileSync(join(d, chemin), contenu);
        }
        const rapport = join(tmpdir(), `${relative(tmpdir(), d)}-rapport.json`);
        spawnSync(binaire, ['detect', '--no-git', '--source', d, '--config', join(racine, '.gitleaks.toml'), '--no-banner',
          '--report-format', 'json', '--report-path', rapport], { encoding: 'utf8' });
        const trouves = JSON.parse(readFileSync(rapport, 'utf8'));
        rmSync(rapport, { force: true });
        return trouves.map((t) => ({ ...t, File: relative(d, resolve(d, t.File)) }));
      } finally {
        rmSync(d, { recursive: true, force: true });
      }
    }
    const analyser = (fichiers) => detecter(fichiers).map((t) => `${t.File} ${t.Secret}`).sort();

    it('jeton au format précis dans un test, même marqué : signalé par sa propre règle (exception limitée à generic-api-key)', () => {
      const fichiers = Object.fromEntries(FORMATS_JETONS.map(({ regle }) => [
        `server/test/${regle}.test.js`,
        `const marquee = '${MARQUEUR}abc';\nconst jeton = ${JSON.stringify(jetonFictif(regle))};\n`,
      ]));
      const regles = detecter(fichiers).map((t) => `${t.File} ${t.RuleID}`).sort();
      expect(regles).toEqual(FORMATS_JETONS.map(({ regle }) => `server/test/${regle}.test.js ${regle}`).sort());
    }, DELAI_GITLEAKS_MS);

    it('valeur marquée ignorée dans les tests seulement ; toute autre valeur signalée', () => {
      const marquee = `${MARQUEUR}123`;
      expect(analyser({
        'server/test/a.test.js': ligne(marquee),
        'client/test/a.test.js': ligne(`${MARQUEUR}abc-2`),
        'server/src/a.js': ligne(marquee),
        'server/test/b.test.js': ligne(autre),
        'server/test/c.test.js': ligne(`x${marquee}`),
        'server/test/d.test.js': ligne(`${marquee}-ABC`),
      })).toEqual([
        `server/src/a.js ${marquee}`,
        `server/test/b.test.js ${autre}`,
        `server/test/c.test.js x${marquee}`,
        `server/test/d.test.js ${marquee}-ABC`,
      ]);
    }, DELAI_GITLEAKS_MS);

    // Ancien faux positif (story #182, mot de passe fictif d'un test de script supprimé depuis) : autrefois ignoré
    // par son empreinte de commit, désormais par le marqueur. Sauté si ce commit est absent (clone partiel).
    const commitHistorique = '9d5cf33cd8a4379beebd8fbd463ddd4da322212b';
    const present = spawnSync('git', ['cat-file', '-e', `${commitHistorique}^{commit}`], { cwd: racine }).status === 0;
    it.skipIf(!present)('ancien faux positif de l’historique couvert par le marqueur, sans empreinte', () => {
      const d = mkdtempSync(join(tmpdir(), 'maths-gitleaks-'));
      const statut = (configuration) => spawnSync(binaire, ['detect', '--source', racine, '--config', configuration,
        '--no-banner', '--redact', '--log-opts', `-1 ${commitHistorique}`], { encoding: 'utf8' }).status;
      try {
        writeFileSync(join(d, 'defaut.toml'), '[extend]\nuseDefault = true\n');
        expect(statut(join(d, 'defaut.toml'))).toBe(1); // règles par défaut seules : signalé
        expect(statut(join(racine, '.gitleaks.toml'))).toBe(0); // configuration du projet : ignoré
      } finally {
        rmSync(d, { recursive: true, force: true });
      }
    }, DELAI_GITLEAKS_MS);
  });
});
