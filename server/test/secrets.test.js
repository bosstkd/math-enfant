// Hygiène du dépôt avant publication : aucun secret en dur, fichiers sensibles exclus, configuration documentée.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  chargerRegles, chargerReglesProjet, COMMENTAIRE_AUTORISATION, creerDetecteur, decoderUnPassage, entropie, enTete,
  extraireConfigDefaut, FICHIER_REGLES, fusionnerConfig, lireFichierRegles, lireToml, PROFONDEUR_DECODAGE, regexGo,
  reglesDepuisConfig, traduireRegex,
} from '../../scripts/regles-gitleaks.mjs';
import { exempleFictif, FORMATS_JETONS, jetonFictif, jetonsLitteraux, REGLE_MARQUEUR, REGLES_GITLEAKS } from './jetonsFictifs.js';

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

/** Tous les fichiers texte du projet (toute extension ; binaires écartés), pour la recherche de jetons. */
function fichiersTexteDuProjet(dossier = racine) {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) {
      const ignore = DOSSIERS_IGNORES.has(nom) || (dossier === racine && DOSSIERS_IGNORES_RACINE.has(nom));
      return ignore ? [] : fichiersTexteDuProjet(chemin);
    }
    return readFileSync(chemin).includes(0) ? [] : [chemin];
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
    // SESSION_SECRET (story #255) : valeur manifestement fictive exigée (« exemple-fictif-… », sans chiffre : hors de
    // portée de la règle generic-api-key de gitleaks) ; toutes les autres valeurs sensibles restent vides.
    for (const v of variables.filter((x) => /PASSWORD|SECRET|TOKEN|KEY/.test(x.nom))) {
      if (v.nom === 'SESSION_SECRET') expect(v.valeur, v.nom).toMatch(/^exemple-fictif-[a-z-]+$/);
      else expect(v.valeur, v.nom).toBe('');
    }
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
  // il se construit à l'exécution (jetonFictif). Contrôle sans binaire, avec TOUTES les règles par défaut de gitleaks
  // (story #220), sur tous les fichiers texte (tests compris, toute extension) ; chemin relatif comme gitleaks.
  it('aucun jeton au format précis écrit en littéral (même dans les tests : à construire à l’exécution)', () => {
    const fichiers = fichiersTexteDuProjet();
    expect(fichiers.length).toBeGreaterThan(200);
    const trouves = fichiers.flatMap((f) => {
      const chemin = relative(racine, f).split('\\').join('/');
      return jetonsLitteraux(readFileSync(f, 'utf8'), chemin).map((regle) => `${chemin} : ${regle}`);
    });
    expect(trouves).toEqual([]);
  });

  // Story #235 : même contrôle que le job CI « secrets » (gitleaks detect --no-git), sans le binaire : toutes les
  // règles, generic-api-key comprise avec l'exception du marqueur (.gitleaks.toml), jetons encodés (base64, hex,
  // percent) décodés ; les commentaires gitleaks:allow ne masquent rien ici (le dépôt n'en a pas besoin).
  it('aucun secret pour gitleaks rejoué en JavaScript (configuration du projet, décodage, generic-api-key comprise)', () => {
    const detecteur = creerDetecteur(chargerReglesProjet(), { commentaires: false });
    const trouves = fichiersTexteDuProjet().flatMap((f) => {
      const chemin = relative(racine, f).split('\\').join('/');
      return detecteur.detecter(readFileSync(f, 'utf8'), chemin).map((t) => `${chemin} : ${t.regle}${t.decodage ? ` (${t.decodage})` : ''}`);
    });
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

  it('jetons au format précis : un exemple construit à l’exécution par règle, jamais couvert par le marqueur', () => {
    const marqueur = new RegExp(/regexes = \['''(.*)'''\]/.exec(config)[1]);
    expect(new Set(FORMATS_JETONS.map((f) => f.regle)).size).toBe(FORMATS_JETONS.length);
    for (const { regle, exemple } of FORMATS_JETONS) {
      const { texte, chemin, jeton } = exemple();
      expect(regle).not.toBe(REGLE_MARQUEUR);
      expect(jetonFictif(regle)).toBe(jeton);
      expect(jetonsLitteraux(texte, chemin), regle).toContain(regle);
      expect(marqueur.test(jeton), regle).toBe(false);
      // Même collé au marqueur, il reste signalé par sa propre règle : l'exception ne vise que generic-api-key
      // (vérifié avec le vrai gitleaks ci-dessous).
    }
    expect(() => jetonFictif(REGLE_MARQUEUR)).toThrow(/sans exemple/);
    expect(() => jetonFictif('regle-inconnue')).toThrow(/sans exemple/);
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

    it('règles versionnées = configuration par défaut embarquée dans le binaire VERSION_GITLEAKS', () => {
      expect(spawnSync(binaire, ['version'], { encoding: 'utf8' }).stdout.trim().replace(/^v/, '')).toBe(version);
      const resolu = binaire === 'gitleaks' ? spawnSync('sh', ['-c', 'command -v gitleaks'], { encoding: 'utf8' }).stdout.trim() : binaire;
      expect(lireRacine('server/test/defaut.gitleaks.toml')).toBe(enTete(version) + extraireConfigDefaut(readFileSync(resolu)));
    });

    it('jeton de chaque règle à format précis dans un test, même marqué : signalé par sa propre règle (exception limitée à generic-api-key)', () => {
      const exemples = FORMATS_JETONS.map(({ regle }) => ({ regle, ...exempleFictif(regle) }));
      const fichiers = Object.fromEntries(exemples.map(({ regle, chemin, texte }) => [
        `server/test/${regle}/${chemin}`, `marquee = '${MARQUEUR}abc'\n${texte}`,
      ]));
      const vues = new Set(detecter(fichiers).map((t) => `${t.File} ${t.RuleID}`));
      const manquants = exemples.map(({ regle, chemin }) => `server/test/${regle}/${chemin} ${regle}`).filter((c) => !vues.has(c));
      expect(manquants).toEqual([]);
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

    // Story #235 : le détecteur JavaScript donne les mêmes résultats que gitleaks (règle, secret) sur des jetons
    // encodés, des commentaires gitleaks:allow et la règle generic-api-key avec la configuration du projet.
    it('détecteur JavaScript = gitleaks : base64, hex, percent, gitleaks:allow, generic-api-key', () => {
      const b64 = (t) => Buffer.from(t).toString('base64');
      const regles = ['github-pat', 'aws-access-token', 'slack-bot-token', 'openai-api-key', 'gitlab-pat'];
      const fichiers = {};
      for (const regle of regles) {
        const { jeton } = exempleFictif(regle);
        Object.assign(fichiers, {
          [`${regle}/base64.txt`]: `v = ${b64(jeton)}\n`,
          [`${regle}/base64url.txt`]: `v = ${Buffer.from(`>?${jeton}`).toString('base64url')}\n`,
          [`${regle}/hex.txt`]: `v = ${Buffer.from(jeton).toString('hex')}\n`,
          [`${regle}/percent.txt`]: `v = %20${encodeURIComponent(jeton).replace(/_/g, '%5F')}\n`,
          [`${regle}/double.txt`]: `v = ${b64(Buffer.from(b64(jeton)).toString('hex'))}\n`,
          [`${regle}/profond.txt`]: `v = ${[1, 2, 3, 4, 5, 6].reduce((t) => b64(t), jeton)}\n`,
          [`${regle}/autorise.txt`]: `v = ${jeton} // ${COMMENTAIRE_AUTORISATION}\nw = ${b64(jeton)} # ${COMMENTAIRE_AUTORISATION}\n`,
        });
      }
      Object.assign(fichiers, {
        'server/src/generique.js': ligne(autre),
        'server/test/marque.test.js': ligne(`${MARQUEUR}abc-9`),
        'server/src/marque.js': ligne(`${MARQUEUR}abc-9`),
        'server/src/generique64.js': `api_key = "${b64(autre)}"\n`, // base64 sans chiffre : non décodé
        'server/src/generique64-chiffres.js': `api_key = "${b64(['Kt4QZ4Eb', 'rfgcxg4w'].join(''))}"\n`,
      });
      const detecteur = creerDetecteur(chargerReglesProjet());
      const js = Object.entries(fichiers).flatMap(([chemin, texte]) => detecteur.detecter(texte, chemin)
        .map((t) => `${chemin} ${t.regle} ${t.secret}`)).sort();
      const go = detecter(fichiers).map((t) => `${t.File} ${t.RuleID} ${t.Secret}`).sort();
      expect(js).toEqual(go);
      expect(go.some((l) => l.includes('/hex.txt'))).toBe(true);
      expect(go.some((l) => l.includes('/autorise.txt') || l.includes('/profond.txt'))).toBe(false);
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

// Story #220 : la liste des formats de jetons n'est plus partielle (8 règles recopiées à la main) : toutes les règles
// par défaut de gitleaks sont rejouées en JavaScript (scripts/regles-gitleaks.mjs), sans binaire.
describe('règles par défaut de gitleaks rejouées sans binaire (scripts/regles-gitleaks.mjs)', () => {
  const version = /^VERSION_GITLEAKS=(\S+)$/m.exec(lireRacine('scripts/gitleaks.sh'))[1];
  const ANCIENNES_REGLES = ['github-pat', 'gitlab-pat', 'aws-access-token', 'slack-bot-token', 'stripe-access-token',
    'npm-access-token', 'jwt', 'private-key'];

  it('fichier versionné : recopie de la configuration de VERSION_GITLEAKS, ignorée par gitleaks lui-même', () => {
    expect(relative(racine, FICHIER_REGLES)).toBe(join('server', 'test', 'defaut.gitleaks.toml'));
    const { version: versionFichier, config } = lireFichierRegles(readFileSync(FICHIER_REGLES, 'utf8'));
    expect(versionFichier).toBe(version);
    expect(config).toMatch(/^# This file has been auto-generated/);
    expect(REGLES_GITLEAKS.version).toBe(version);
    // Le chemin du fichier est couvert par l'exception globale de gitleaks (« gitleaks\.toml ») : ses expressions ne
    // sont jamais signalées, ni par gitleaks ni par le détecteur JavaScript.
    expect(REGLES_GITLEAKS.exception.paths.some((p) => regexGo(p).test('server/test/defaut.gitleaks.toml'))).toBe(true);
    expect(() => lireFichierRegles('# autre\n')).toThrow(/En-tête/);
  });

  it('toutes les règles à format précis sont couvertes (plus seulement les 8 d’origine)', () => {
    const attendues = REGLES_GITLEAKS.regles.filter((r) => r.regex !== undefined && r.id !== REGLE_MARQUEUR).map((r) => r.id);
    expect(REGLES_GITLEAKS.regles.length).toBeGreaterThan(200);
    expect(FORMATS_JETONS.map((f) => f.regle)).toEqual(attendues);
    expect(attendues).toEqual(expect.arrayContaining([...ANCIENNES_REGLES, 'openai-api-key', 'anthropic-api-key', 'gcp-api-key']));
    expect(attendues.length).toBeGreaterThan(ANCIENNES_REGLES.length * 10);
  });

  it('un jeton d’un format hors des 8 d’origine, écrit en dur dans un test, est trouvé par Vitest', () => {
    const autres = FORMATS_JETONS.filter((f) => !ANCIENNES_REGLES.includes(f.regle));
    expect(autres.length).toBeGreaterThan(200);
    for (const { regle } of autres) {
      const { texte, chemin } = exempleFictif(regle);
      expect(jetonsLitteraux(`// test\n${texte}`, `server/test/${chemin}`), regle).toContain(regle);
    }
  });

  it('chargerRegles relit le fichier versionné ; fichier sans en-tête refusé', () => {
    expect(chargerRegles()).toEqual(REGLES_GITLEAKS);
    expect(() => creerDetecteur(REGLES_GITLEAKS)).not.toThrow();
    expect(() => chargerRegles(join(racine, '.gitleaks.toml'))).toThrow(/En-tête/);
  });

  describe('lecture TOML', () => {
    it('tables, tableaux de tables, chaînes, nombres, booléens, tableaux multilignes commentés', () => {
      const q = "'''";
      expect(lireToml([
        '# commentaire', 'title = "t\\u00e9\\"x"', '[allowlist]', 'paths = [', `  ${q}a\\.b${q}, # note`, "  'c',", ']',
        '[[rules]]', 'id = "r1"', `regex = ${q}x'y${q}`, 'entropy = 3.5', '[[rules.allowlists]]', 'stopwords = []',
        '[[rules]]', 'id = "r2"', 'actif = true',
      ].join('\n'))).toEqual({
        title: 'té"x',
        allowlist: { paths: ['a\\.b', 'c'] },
        rules: [{ id: 'r1', regex: "x'y", entropy: 3.5, allowlists: [{ stopwords: [] }] }, { id: 'r2', actif: true }],
      });
    });

    it('forme non prise en charge : erreur explicite', () => {
      expect(() => lireToml('a = """x"""')).toThrow(/multiligne/);
      expect(() => lireToml('a = {b = 1}')).toThrow(/non prise en charge/);
      expect(() => lireToml('a.b c')).toThrow(/non prise en charge/);
    });

    it('champ de règle ou d’exception inconnu : refusé plutôt qu’ignoré', () => {
      expect(() => reglesDepuisConfig({ rules: [{ id: 'r', regex: 'a', requiredRules: [] }] }, '0')).toThrow(/non pris en charge/);
      expect(() => reglesDepuisConfig({ allowlist: { commits: [] }, rules: [] }, '0')).toThrow(/non pris en charge/);
      expect(reglesDepuisConfig({ rules: [{ id: 'r', description: 'd', regex: 'a' }] }, '0'))
        .toEqual({ version: '0', exception: {}, regles: [{ id: 'r', regex: 'a' }] });
    });
  });

  describe('traduction des expressions Go (RE2) en JavaScript', () => {
    const accepte = (go, texte) => new RegExp(`^(?:${traduireRegex(go).source})$`, traduireRegex(go).flags).test(texte);
    it.each([
      ['(?i)abc', 'AbC', true],
      ['ab(?i)cd', 'abCD', true],
      ['ab(?i)cd', 'ABcd', false],
      ['(?i:ab)c', 'ABc', true],
      ['(?i:ab)c', 'abC', false],
      ['(?i)a(?-i:b)c', 'AbC', true],
      ['(?i)a(?-i:b)c', 'ABC', false],
      ['(?i)[a-c]x', 'Bx', true],
      ['(?i)[^a-c]', 'B', false],
      ['a(?s:.)b', 'a\nb', true],
      ['a.b', 'a\nb', false],
      ['ab\\z', 'ab', true],
      ['\\Aab', 'ab', true],
      ['[[:alnum:]]{3}', 'a1Z', true],
      ['[[:alnum:]]', '_', false],
      ['(?P<nom>a)b', 'ab', true],
      ['[\\x60]', '`', true],
      ['[^]]+', 'ab', true],
      ['{{x}}', '{{x}}', true],
    ])('%s sur %j : %s', (go, texte, attendu) => expect(accepte(go, texte)).toBe(attendu));

    // Story #235 : constructions de Go absentes de gitleaks 8.30.1 mais traduites, pour qu'une nouvelle version qui
    // les emploierait se régénère sans retouche du module.
    it.each([
      ['\\Qa.b*\\E+', 'a.b**', true],
      ['\\Qa.b*\\E', 'axbb', false],
      ['\\Q(x)[y]{z}|/', '(x)[y]{z}|/', true],
      ['(?i)\\Qab\\E', 'aB', true],
      ['(?i:\\Qab\\E)c', 'ABC', false],
      ['\\pL+', 'éA', true],
      ['\\pL', '1', false],
      ['\\p{Lu}', 'a', false],
      ['(?i)\\p{Lu}', 'a', true],
      ['\\p{Greek}+', 'αβ', true],
      ['\\p{^Greek}', 'α', false],
      ['\\PL', '1', true],
      ['[\\p{N}_]+', '٣_1', true],
      ['[^\\pL]', 'é', false],
      ['\\x{e9}', 'é', true],
      ['a.b', 'a\rb', true],
      ['(?m)^b$', 'b', true],
      ['(?s)a.b', 'a\nb', true],
      ['[a\\-z]+', 'a-z', true],
      ['\\_\\#\\@x', '_#@x', true],
      ['a}]', 'a}]', true],
    ])('%s sur %j : %s', (go, texte, attendu) => expect(accepte(go, texte)).toBe(attendu));

    it('(?U) : répétitions paresseuses, « ? » les rend gourmandes ; (?m) : ^ et $ en fin de ligne', () => {
      expect('aaa'.match(regexGo('(?U)a+'))[0]).toBe('a');
      expect('aaa'.match(regexGo('(?U)a+?'))[0]).toBe('aaa');
      expect('aaa'.match(regexGo('(?U:a{1,3})a*'))[0]).toBe('aaa');
      expect('aaa'.match(regexGo('a+?'))[0]).toBe('a');
      expect('x=1\ny=22\n'.match(regexGo('(?m)^y=(\\d+)$'))[1]).toBe('22');
      expect(regexGo('^y=(\\d+)$').test('x=1\ny=22')).toBe(false);
    });

    it('groupe nommé gardé ; construction sans équivalent : échec explicite', () => {
      expect('ab'.match(regexGo('(?P<nom>a)b')).groups.nom).toBe('a');
      expect(() => traduireRegex('\\C')).toThrow(/Échappement Go non pris en charge : \\C/);
      expect(() => traduireRegex('\\1')).toThrow(/non pris en charge/);
      expect(() => traduireRegex('\\p{Inconnue}')).toThrow(/Propriété Unicode Go non prise en charge/);
      expect(() => traduireRegex('(?x)a')).toThrow(/Option Go non prise en charge : x/);
      expect(() => traduireRegex('(a')).toThrow(/non fermé/);
      expect(() => traduireRegex('[[:^alpha:]]')).toThrow(/POSIX/);
      expect(() => traduireRegex('[\\w-z]')).toThrow(/Intervalle/);
    });

    it('régénération : une configuration qui emploie \\p{…}, (?U) et \\Q…\\E est écrite ; \\C échoue explicitement', () => {
      const d = mkdtempSync(join(tmpdir(), 'maths-regles-'));
      const config = (regex) => ['# This file has been auto-generated by x', 'title = "gitleaks config"', '[[rules]]',
        'id = "nouvelle"', `regex = '''${regex}'''`, 'keywords = ["k"]', ''].join('\n');
      const lancer = (regex) => {
        writeFileSync(join(d, 'binaire'), Buffer.concat([Buffer.from([0, 1]), Buffer.from(config(regex)), Buffer.from([0, 2])]));
        return spawnSync(process.execPath, [join(racine, 'scripts', 'regles-gitleaks.mjs'), join(d, 'binaire'), '9.0.0',
          join(d, 'sortie.toml')], { encoding: 'utf8' });
      };
      try {
        const ok = lancer('(?U)k\\Q.+\\E\\p{Lu}+');
        expect(ok.status, ok.stderr).toBe(0);
        const { regles } = chargerRegles(join(d, 'sortie.toml'));
        const detecteur = creerDetecteur({ regles });
        expect(detecteur.detecter('k.+ABC').map((t) => t.secret)).toEqual(['k.+A']);
        const echec = lancer('k\\C');
        expect(echec.status).not.toBe(0);
        expect(echec.stderr).toMatch(/Échappement Go non pris en charge : \\C/);
      } finally {
        rmSync(d, { recursive: true, force: true });
      }
    });
  });

  describe('détection comme gitleaks', () => {
    const detecteur = creerDetecteur({
      exception: { paths: ['gitleaks\\.toml'], stopwords: ['exemple'] },
      regles: [
        { id: 'jeton-x', regex: '\\b(xtk_[a-z0-9]{12})\\b', keywords: ['xtk_'], entropy: 3 },
        { id: 'groupe-2', regex: 'cle=(a)?([0-9]{4})', keywords: ['cle='], secretGroup: 2 },
        { id: 'fichier', regex: 'motdepasse=(\\w+)', path: '\\.ini$', keywords: ['motdepasse'] },
        { id: 'excepte', regex: '(AKX[A-Z]{8,})', keywords: ['akx'], exceptions: [{ regexes: ['.+EXEMPLE$'] }] },
        { id: 'chemin-seul', path: '\\.p12$' },
      ],
    });
    const regles = (texte, chemin) => detecteur.detecter(texte, chemin).map((t) => `${t.regle} ${t.secret}`);

    it('entropie de Shannon', () => {
      expect(entropie('')).toBe(0);
      expect(entropie('aaaa')).toBe(0);
      expect(entropie('abab')).toBe(1);
    });

    it('mot-clé, groupe du secret, entropie, chemin, exceptions', () => {
      expect(regles('v = xtk_a1b2c3d4e5f6')).toEqual(['jeton-x xtk_a1b2c3d4e5f6']);
      expect(regles('v = xtk_aaaaaaaaaaaa')).toEqual([]); // entropie insuffisante
      expect(regles('v = xtk_a1b2exemple0')).toEqual([]); // mot d'arrêt global
      expect(regles('cle=a1234')).toEqual(['groupe-2 1234']);
      expect(regles('motdepasse=s3cr3t', 'a.txt')).toEqual([]);
      expect(regles('motdepasse=s3cr3t', 'a.ini')).toEqual(['fichier s3cr3t']);
      expect(regles('AKXABCDEFGHI')).toEqual(['excepte AKXABCDEFGHI']);
      expect(regles('AKXABCDEFEXEMPLE')).toEqual([]);
      expect(regles('rien', 'certificat.p12')).toEqual(['chemin-seul certificat.p12']);
      expect(regles('v = xtk_a1b2c3d4e5f6', 'config/projet.gitleaks.toml')).toEqual([]); // chemin exclu
    });

    it('jeton encodé en base64 (standard ou url), hex ou percent : trouvé après décodage, jusqu’à 5 niveaux', () => {
      const jeton = 'xtk_a1b2c3d4e5f6';
      const b64 = (t) => Buffer.from(t).toString('base64');
      const trouve = (texte) => detecteur.detecter(texte).map((t) => `${t.regle} ${t.secret} ${t.decodage ?? ''}`.trim());
      expect(trouve(`v = ${b64(jeton)}`)).toEqual([`jeton-x ${jeton} base64`]);
      expect(trouve(`v = ${Buffer.from(`>?${jeton}`).toString('base64url')}`)).toEqual([`jeton-x ${jeton} base64`]);
      expect(trouve(`v = ${Buffer.from(jeton).toString('hex').toUpperCase()}`)).toEqual([`jeton-x ${jeton} hex`]);
      expect(trouve(`v = %20${jeton.replace('_', '%5F')}`)).toEqual([`jeton-x ${jeton} percent`]);
      let encode = jeton;
      for (let n = 1; n <= PROFONDEUR_DECODAGE; n += 1) encode = b64(encode);
      expect(trouve(encode)).toEqual([`jeton-x ${jeton} base64`]);
      expect(trouve(b64(encode))).toEqual([]); // au-delà de --max-decode-depth
      expect(trouve(Buffer.concat([Buffer.from(jeton), Buffer.from([1])]).toString('base64'))).toEqual([]); // non imprimable
      expect(trouve(`v = ${Buffer.from(jeton).toString('hex')}a`)).toEqual([]); // hex de longueur impaire
      expect(decoderUnPassage('YTdBNFZIckpMRkZybVRCag==').plages).toEqual([]); // base64 sans chiffre : non décodé
      expect(creerDetecteur({ regles: [{ id: 'x', regex: 'xtk_[a-z0-9]{12}' }] }, { profondeur: 0 }).detecter(b64(jeton))).toEqual([]);
    });

    it('passage de décodage : segments remplacés, plages décodées repérées', () => {
      const b = Buffer.from('bonjour tout le monde').toString('base64');
      expect(decoderUnPassage(`a ${b} z`)).toEqual({
        texte: 'a bonjour tout le monde z', plages: [{ debut: 2, fin: 23, encodage: 'base64' }],
      });
      expect(decoderUnPassage('aucun segment').plages).toEqual([]);
      // Au-delà du 1er passage, seuls les segments touchant une plage déjà décodée sont relus.
      expect(decoderUnPassage(b, [{ debut: 100, fin: 101 }]).plages).toEqual([]);
    });

    it(`commentaire ${COMMENTAIRE_AUTORISATION} : ligne ignorée, sauf détecteur réglé pour ne pas l’honorer`, () => {
      const texte = `v = xtk_a1b2c3d4e5f6 // ${COMMENTAIRE_AUTORISATION}\nw = xtk_f6e5d4c3b2a1\n`;
      expect(regles(texte)).toEqual(['jeton-x xtk_f6e5d4c3b2a1']);
      expect(regles(`v = ${Buffer.from('xtk_a1b2c3d4e5f6').toString('base64')} # ${COMMENTAIRE_AUTORISATION}`)).toEqual([]);
      const strict = creerDetecteur({ regles: [{ id: 'jeton-x', regex: 'xtk_[a-z0-9]{12}' }] }, { commentaires: false });
      expect(strict.detecter(texte)).toHaveLength(2);
    });

    it('generic-api-key rejouée avec la configuration du projet : valeur marquée ignorée dans les tests seulement', () => {
      const projet = creerDetecteur(chargerReglesProjet());
      expect(projet.regles).toContain(REGLE_MARQUEUR);
      const valeur = ['Zq8xK3mP', '9wL2vR7t'].join('');
      const ligne = (v) => `const api_key = '${v}';\n`;
      const generiques = (texte, chemin) => projet.detecter(texte, chemin).filter((t) => t.regle === REGLE_MARQUEUR).map((t) => t.secret);
      expect(generiques(ligne(valeur), 'server/src/a.js')).toEqual([valeur]);
      expect(generiques(ligne('valeur-fictive-abc-1'), 'server/test/a.test.js')).toEqual([]);
      expect(generiques(ligne('valeur-fictive-abc-1'), 'server/src/a.js')).toEqual(['valeur-fictive-abc-1']);
      expect(generiques(`api_key = "${Buffer.from(valeur).toString('base64')}"\n`, 'a.txt')).toHaveLength(2);
    });

    it('fusion de .gitleaks.toml avec la configuration par défaut (comme [extend] useDefault)', () => {
      const defaut = { title: 't', rules: [{ id: 'r', regex: 'a', keywords: ['a'], allowlists: [{ stopwords: ['x'] }] }] };
      expect(fusionnerConfig(defaut, { extend: { useDefault: true }, rules: [
        { id: 'r', keywords: ['b'], allowlists: [{ paths: ['p'] }] }, { id: 'n', regex: 'n' },
      ] }).rules).toEqual([
        { id: 'r', regex: 'a', keywords: ['a', 'b'], allowlists: [{ stopwords: ['x'] }, { paths: ['p'] }] },
        { id: 'n', regex: 'n' },
      ]);
      expect(defaut.rules[0].keywords).toEqual(['a']); // configuration par défaut intacte
      expect(() => fusionnerConfig(defaut, { rules: [] })).toThrow(/useDefault/);
      expect(() => fusionnerConfig(defaut, { extend: { useDefault: true, path: 'x' } })).toThrow(/path/);
      expect(() => fusionnerConfig(defaut, { extend: { useDefault: true }, allowlists: [] })).toThrow(/globale/);
    });

    it('règle écartée (generic-api-key laissée au marqueur du projet)', () => {
      expect(creerDetecteur(REGLES_GITLEAKS, { exclues: [REGLE_MARQUEUR] }).regles).not.toContain(REGLE_MARQUEUR);
      expect(creerDetecteur(REGLES_GITLEAKS).regles).toContain(REGLE_MARQUEUR);
    });
  });
});
