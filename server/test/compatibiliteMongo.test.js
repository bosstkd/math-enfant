// Opérateurs MongoDB admis : le code serveur ne doit employer que des opérateurs exécutés pour de vrai sur MongoDB
// 4.4.29 (seule version du dépôt) : tout nouvel opérateur fait échouer ce test tant qu'il n'a pas reçu un exemple
// exécutable dans test/operateursMongo.js (EXEMPLES_OPERATEURS), exécuté sur une vraie base par
// test/mongo.integration.test.js (image des tests : service mongo de docker-compose.test.yml).
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXEMPLES_OPERATEURS, OPERATEURS_ADMIS, OPTIONS_INDEX_ADMISES } from './operateursMongo.js';
import { fichiersDuDepot } from './referencesMongo.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');


// Opérateurs employés : clés d'objet `$xxx:` (les chemins de champ '$niveau' et variables '$$x' sont des valeurs).
export function operateursEmployes(code) {
  const sansCommentaires = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return [...sansCommentaires.matchAll(/[{,\s]['"]?(\$[a-zA-Z]+)['"]?\s*:/g)].map((m) => m[1]);
}

const sources = [
  ...readdirSync(join(racine, 'server', 'src')).map((f) => join(racine, 'server', 'src', f)),
  ...readdirSync(join(racine, 'partage')).map((f) => join(racine, 'partage', f)),
].filter((f) => f.endsWith('.js'));

describe('Opérateurs MongoDB vérifiés sur MongoDB 4.4.29', () => {
  it('repère les opérateurs, pas les chemins de champ', () => {
    expect(operateursEmployes("x = { $set: { niveau: { $max: ['$niveau', '$$a'] } }, 'b': 1, \"$inc\": 2 };")).toEqual([
      '$set',
      '$max',
      '$inc',
    ]);
  });

  it('le code serveur et partagé n’emploie que des opérateurs vérifiés sur une vraie base', () => {
    const employes = new Set(sources.flatMap((f) => operateursEmployes(readFileSync(f, 'utf8'))));
    expect(employes.size).toBeGreaterThan(5);
    const inconnus = [...employes].filter((op) => !OPERATEURS_ADMIS.includes(op));
    expect(inconnus, 'opérateur sans exemple exécuté sur MongoDB 4.4 : l’ajouter à EXEMPLES_OPERATEURS (test/operateursMongo.js)').toEqual([]);
  });

  it('chaque opérateur admis a au moins un exemple exécutable (contexte, résultat attendu)', () => {
    for (const [operateur, exemples] of Object.entries(EXEMPLES_OPERATEURS)) {
      expect(operateur).toMatch(/^\$[a-zA-Z]+$/);
      expect(exemples.length, operateur).toBeGreaterThan(0);
      for (const e of exemples) {
        expect(typeof e.executer, operateur).toBe('function');
        expect(e.contexte, operateur).toBeTruthy();
        expect(e, operateur).toHaveProperty('attendu');
      }
    }
  });

  it('la liste ne garde aucun opérateur qui n’est plus employé', () => {
    const employes = new Set(sources.flatMap((f) => operateursEmployes(readFileSync(f, 'utf8'))));
    expect(OPERATEURS_ADMIS.filter((op) => !employes.has(op))).toEqual([]);
  });
});

// Story #225 : plus de liste tenue à la main des opérateurs des versions récentes. La liste fermée OPERATEURS_ADMIS (chaque
// opérateur exécuté sur MongoDB 4.4.29) s'applique à TOUT le JavaScript du dépôt (code, tests, scripts, e2e) : un
// opérateur nouveau, quelle que soit la version de MongoDB qui l'a introduit, fait échouer ce test tant qu'il n'a
// pas d'exemple exécuté. Seules exceptions : clés « $… » qui ne sont pas des opérateurs MongoDB.
export const CLES_DOLLAR_NON_OPERATEURS = {
  $date: 'Extended JSON des journaux de mongod (server/test/preuveMongo44.test.js)',
  $HOME: 'variable shell citée dans un texte attendu (server/test/scripts.test.js)',
};

const estJavaScript = (f) => /\.(?:m?js|jsx)$/.test(f);

/** Opérateurs de chaque fichier JavaScript du dépôt hors liste fermée : « fichier : $op ». */
export function operateursHorsListe(fichiers, lire) {
  const admis = new Set([...OPERATEURS_ADMIS, ...Object.keys(CLES_DOLLAR_NON_OPERATEURS)]);
  return fichiers.filter(estJavaScript).flatMap((f) => [...new Set(operateursEmployes(lire(f)))].filter((op) => !admis.has(op)).map((op) => `${f} : ${op}`));
}

describe('Opérateurs MongoDB : liste fermée sur tout le JavaScript du dépôt (story #225)', () => {
  const fichiers = fichiersDuDepot();
  const lire = (f) => readFileSync(join(racine, f), 'utf8');

  it('signale tout opérateur sans exemple exécuté, quelle que soit sa version (aucune liste de versions à tenir)', () => {
    const contenus = {
      'a.js': `db.c.aggregate([{ ${'$'}setWindowFields: {} }, { ${'$'}set: { a: { ${'$'}max: [1, 2] } } }]);`,
      'b.mjs': `x = { ${'$'}operateurDeDemain: 1, ${'$'}date: '2026' };`,
      'c.md': `{ ${'$'}dateAdd: 1 }`, // prose : jamais exécutée
    };
    expect(operateursHorsListe(Object.keys(contenus), (f) => contenus[f])).toEqual(['a.js : $setWindowFields', 'b.mjs : $operateurDeDemain']);
  });

  it('parcourt le code serveur, partagé, e2e, les tests et les scripts', () => {
    for (const f of ['server/src/progression.js', 'partage/niveaux.js', 'server/e2e/apiE2e.js', 'server/test/mongo.integration.test.js', 'scripts/repeter-deploiement.mjs']) {
      expect(fichiers, f).toContain(f);
    }
  });

  it('aucun opérateur hors OPERATEURS_ADMIS dans tout le JavaScript du dépôt', () => {
    const hors = operateursHorsListe(fichiers, lire);
    expect(hors, 'opérateur sans exemple exécuté sur MongoDB 4.4 : l’ajouter à EXEMPLES_OPERATEURS (test/operateursMongo.js)').toEqual([]);
  });

  it('chaque exception est encore employée (aucune exception périmée)', () => {
    const employes = new Set(fichiers.filter(estJavaScript).flatMap((f) => operateursEmployes(lire(f))));
    for (const cle of Object.keys(CLES_DOLLAR_NON_OPERATEURS)) expect(employes.has(cle), cle).toBe(true);
  });

  it('plus de liste d’opérateurs 5.0+ tenue à la main', () => {
    expect(lire('server/test/referencesMongo.js')).not.toMatch(/OPERATEURS_MONGO_5|setWindowFields/);
  });
});

// Story #216 : code compatible avec un serveur MongoDB 4.4.
const lireJson = (chemin) => JSON.parse(readFileSync(join(racine, chemin), 'utf8'));

// Versions retenues (verrou npm) : driver npm `mongodb` 7.x (6.x admis), aucun Mongoose. Ces deux branches du driver
// acceptent un serveur 4.4 ; l'exécution réelle sur 4.4.29 est vérifiée par mongo.integration.test.js.
const MAJEURES_DRIVER_ADMISES = [6, 7];


/** Options des appels `createIndex(clé, { options })` d'un source : [{ cle, options: [noms] }]. */
function declarationsIndex(code) {
  return [...code.matchAll(/createIndex\(\s*(\{[^}]*\})\s*(?:,\s*\{([\s\S]*?)\})?\s*\)/g)].map((m) => {
    let options = m[2] ?? '';
    while (/\{[^{}]*\}/.test(options)) options = options.replace(/\{[^{}]*\}/g, ''); // valeurs imbriquées retirées
    return { cle: m[1], options: options.split(',').map((o) => o.split(':')[0].trim().replace(/['"]/g, '')).filter(Boolean) };
  });
}

const sourcesServeur = [...sources, ...readdirSync(join(racine, 'server', 'e2e')).map((f) => join(racine, 'server', 'e2e', f))].filter((f) =>
  f.endsWith('.js'),
);

describe('Compatibilité MongoDB 4.4 : versions, index, collations (story #216)', () => {
  it('driver npm mongodb du verrou en version majeure 6 ou 7 (accepte un serveur 4.4), package.json concordant', () => {
    const verrou = lireJson('server/package-lock.json');
    const version = verrou.packages['node_modules/mongodb']?.version;
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(MAJEURES_DRIVER_ADMISES).toContain(Number(version.split('.')[0]));
    const plage = lireJson('server/package.json').dependencies.mongodb;
    expect(plage).toMatch(new RegExp(`^\\^${version.split('.')[0]}\\.`));
  });

  it('aucun Mongoose (ni dépendance ni verrou) : le driver est employé directement', () => {
    for (const fichier of ['server/package.json', 'server/package-lock.json', 'client/package.json', 'client/package-lock.json', 'package.json']) {
      expect(readFileSync(join(racine, fichier), 'utf8'), fichier).not.toMatch(/mongoose/i);
    }
  });

  it('repère les options d’index déclarées', () => {
    expect(declarationsIndex("c.createIndex({ a: 1 }, { unique: true, 'collation': { locale: 'fr' } }); c.createIndex({ b: 1 })")).toEqual([
      { cle: '{ a: 1 }', options: ['unique', 'collation'] },
      { cle: '{ b: 1 }', options: [] },
    ]);
  });

  it('index déclarés avec les seules options admises, aucune collation dans le code serveur', () => {
    const declarations = sourcesServeur.flatMap((f) => declarationsIndex(readFileSync(f, 'utf8')));
    expect(declarations.length).toBeGreaterThanOrEqual(4);
    expect(declarations.flatMap((d) => d.options).filter((o) => !OPTIONS_INDEX_ADMISES.includes(o))).toEqual([]);
    for (const f of sourcesServeur) expect(readFileSync(f, 'utf8'), f).not.toMatch(/collation/i);
  });
});
