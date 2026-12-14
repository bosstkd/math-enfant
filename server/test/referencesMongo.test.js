// Une seule version MongoDB, 4.4.29, dans tout le dépôt (story #215) : Dockerfile, fichiers Compose, workflows,
// scripts, README, docs, code et verrous npm. Toute référence à une image mongo d'un autre tag, au shell moderne
// (mongosh), à la Stable API (serverApi), à une autre version de MongoDB ou à un opérateur de MongoDB 5.0+ (story #216 :
// $setWindowFields, $dateAdd, $dateDiff, $getField, collections time series…) fait échouer ce test, qui cite le fichier
// et la ligne en cause. Les motifs interdits ne figurent que dans ce fichier et referencesMongo.js (exclus).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FICHIERS_EXCLUS, OPERATEURS_MONGO_5, VERSION_MONGO, fichiersDuDepot, racine, rechercherDansDepot, referencesInterdites } from './referencesMongo.js';
import { versionMongoProduction } from './versionMongo.js';

const motifs = (ligne) => referencesInterdites(ligne).map((r) => r.extrait);

describe('Références MongoDB interdites (détecteur)', () => {
  it.each([
    ['FROM mongo:8', ['mongo:8']],
    ['    image: mongo:4.4', ['mongo:4.4']],
    ['image: "mongo:latest"', ['mongo:latest']],
    ['test: ["CMD", "mongosh", "--quiet"]', ['mongosh']],
    ['new MongoClient(uri, { serverApi: { version: "1" } })', ['serverApi']],
    ['avec la Stable API de MongoDB', ['Stable API']],
    ['export MONGOMS_VERSION=7.0.14', ['MONGOMS_VERSION=7.0.14']],
    ['MONGOMS_VERSION: "6.0.1"', ['MONGOMS_VERSION: "6.0.1']],
    ['contre une vraie base MongoDB 8', ['MongoDB 8']],
    ['mongod 5.0 exige AVX', ['mongod 5.0']],
    ['mongodb-linux-x86_64-ubuntu2004-4.4.28.tgz', ['mongodb-linux-x86_64-ubuntu2004-4.4.28']],
    // Opérateurs et fonctionnalités réservés à MongoDB 5.0 et plus (story #216).
    ["{ $setWindowFields: { sortBy: { le: 1 } } }", ['$setWindowFields']],
    ["{ $dateAdd: { startDate: '$le', unit: 'day', amount: 1 } }", ['$dateAdd']],
    ["{ $dateDiff: { startDate: '$a', endDate: '$b', unit: 'day' } }", ['$dateDiff']],
    ["{ $getField: 'a.b' }, { $setField: {} }, { $unsetField: {} }", ['$getField', '$setField', '$unsetField']],
    ["{ $dateTrunc: {} }, { $dateSubtract: {} }, { $densify: {} }, { $fill: {} }", ['$dateTrunc', '$dateSubtract', '$densify', '$fill']],
    ["{ $topN: {} }, { $top: {} }, { $sortArray: {} }, { $median: {} }, { $percentile: {} }", ['$topN', '$top', '$sortArray', '$median', '$percentile']],
    ["db.createCollection('mesures', { timeseries: { timeField: 'le' } })", ['timeseries']],
    ['collection de type time series', ['time series']],
    ["{ clusteredIndex: { key: { _id: 1 }, unique: true } }", ['clusteredIndex']],
    ["{ changeStreamPreAndPostImages: { enabled: true } }", ['changeStreamPreAndPostImages']],
    ["{ $in: ['admin', '$$USER_ROLES.role'] }", ['$$USER_ROLES']],
  ])('signale « %s »', (ligne, attendus) => {
    expect(motifs(ligne)).toEqual(attendus);
  });

  it.each([
    'FROM mongo:4.4.29',
    'test: ["CMD", "mongo", "--quiet", "--eval", "db.adminCommand(\'ping\')"]',
    'MONGODB_URI=mongodb://mongo:27017/maths-en-jouant',
    'hôte après identifiants : @mongo:27017/?authSource=admin',
    'image mongo:4.4.29.',
    'export MONGOMS_VERSION=4.4.29',
    'MongoDB 4.4 en fin de vie, conteneur mongo 4.4, MongoDB 4.4.29',
    'mongodb-linux-x86_64-ubuntu2004-4.4.29',
    '"mongodb": "^7.10.0", "node_modules/mongodb": { "version": "7.10.0" }, mongodb-7.10.0.tgz',
    'mongodb-memory-server-core 12, les-maths-en-jouant-mongo-1 Up, MongoDB 27017',
    'expect(MONGOMS_VERSION:-)',
    // Opérateurs disponibles en 4.4 (préfixes ou noms proches des opérateurs 5.0+) et variables de scripts.
    "{ $set: { niveau: { $max: ['$niveau', 2] } }, $setOnInsert: { cree: 1 } }",
    "{ $cond: [{ $lte: ['$a', 2] }, 1, 2] }, { $let: { vars: { actuel: '$niveau' }, in: '$$actuel' } }",
    "{ $dateToString: { date: '$le' } }, { $first: '$l' }, { $topology: 1 }, { $shifted: 1 }",
    'for f in "$documents_list"; do echo "$rank_local"; done',
  ])('admet « %s »', (ligne) => {
    expect(motifs(ligne)).toEqual([]);
  });

  it('cite le fichier et la ligne en cause', () => {
    const contenus = { 'a/Dockerfile': 'FROM node\nFROM mongo:8\n', 'b.yml': 'ok\n', 'c.bin': Buffer.from([0, 1, 2]) };
    const resultats = rechercherDansDepot(Object.keys(contenus), (f) => Buffer.from(contenus[f]));
    expect(resultats).toEqual(['a/Dockerfile:2 : image mongo:8 (seule mongo:4.4.29 est admise) — « mongo:8 »']);
  });
});

describe('Opérateurs réservés à MongoDB 5.0 et plus', () => {
  it('liste couvrant les mots-clés de la story #216', () => {
    for (const op of ['setWindowFields', 'dateAdd', 'dateDiff', 'getField']) expect(OPERATEURS_MONGO_5).toContain(op);
    for (const op of OPERATEURS_MONGO_5) expect(motifs(`{ $${op}: 1 }`), op).toEqual([`$${op}`]);
  });
});

describe('Une seule version MongoDB dans le dépôt', () => {
  it('version de référence = FROM de mongo/Dockerfile', () => {
    expect(VERSION_MONGO).toBe('4.4.29');
    expect(versionMongoProduction()).toBe(VERSION_MONGO);
  });

  it('parcourt tout le dépôt (Dockerfile, Compose, workflows, scripts, README, docs, code, verrous npm)', () => {
    const fichiers = fichiersDuDepot();
    for (const attendu of [
      'mongo/Dockerfile',
      'docker-compose.yml',
      'docker-compose.devpilot.yml',
      'docker-compose.test.yml',
      '.github/workflows/ci.yml',
      'scripts/preparer-mongodb.sh',
      'mongo/demarrer-mongo.sh',
      'README.md',
      'CLAUDE.md',
      'docs/02-installation.md',
      'server/e2e/apiE2e.js',
      'server/src/db.js',
      'server/package-lock.json',
      'client/package-lock.json',
      ...FICHIERS_EXCLUS,
    ]) {
      expect(fichiers, attendu).toContain(attendu);
    }
    expect(fichiers.some((f) => f.includes('node_modules/'))).toBe(false);
  });

  it('aucune référence à une autre image, au shell moderne, à la Stable API, à une autre version ni à un opérateur 5.0+', () => {
    const resultats = rechercherDansDepot();
    expect(resultats, `Références MongoDB interdites :\n${resultats.join('\n')}`).toEqual([]);
  });
});

describe('Registre de la dette technique', () => {
  it('dette « MongoDB 4.4 en fin de vie » ouverte, référencée au sommaire', () => {
    const registre = readFileSync(join(racine, 'docs/05-dette-technique.md'), 'utf8');
    expect(registre).toMatch(
      /\| Ouverte \| MongoDB 4\.4 en fin de vie, sans correctif de sécurité : montée de version obligatoire avant toute mise en production \|/,
    );
    expect(registre.match(/^# /gm)).toHaveLength(1);
    expect(readFileSync(join(racine, 'docs/README.md'), 'utf8')).toContain('(05-dette-technique.md)');
  });
});
