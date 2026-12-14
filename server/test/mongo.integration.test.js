// Intégration avec un vrai serveur MongoDB (aucune fausse collection) :
// - MONGODB_URI_TEST fourni (CI : service « mongo ») → cette base est utilisée ;
// - sinon un mongod temporaire est lancé par mongodb-memory-server (binaire téléchargé une fois
//   dans ~/.cache/mongodb-binaries ; CPU sans AVX : voir scripts/preparer-mongodb.sh).
// MongoDB impossible à lancer : tests sautés avec avertissement, ou échec si MONGO_OBLIGATOIRE=1.
// Version : celle de la production (image `mongo:<n>` de docker-compose.devpilot.yml, source unique) ; une autre
// version majeure (MongoDB 4.4 sur un processeur sans AVX) est signalée, et refusée si MONGO_VERSION_OBLIGATOIRE=1 (CI).
import { randomBytes, randomUUID } from 'node:crypto';
import { profilDepuisCle } from '../../partage/profil.js';
import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { majeureMongoProduction } from './versionMongo.js';
import { creerApp } from '../src/app.js';
import { COLLECTION, COLLECTION_LIMITES, IDS_SERIES_GARDES, creerDepotMemoire, creerDepotMongo } from '../src/progression.js';
import { LIMITES } from '../src/limiteur.js';
import { OPERATEURS_4_4_ET_8, verifierOperateurs } from './operateursMongo.js';
import { COLLECTION_REGLAGES, empreinteCle } from '../src/reglages.js';

const ATTENTE_DEMARRAGE = 600_000; // premier téléchargement du binaire

async function demarrerMongo() {
  if (process.env.MONGODB_URI_TEST) return { uri: process.env.MONGODB_URI_TEST, arreter: async () => {} };
  const { MongoMemoryServer } = await import('mongodb-memory-server-core');
  const instance = await MongoMemoryServer.create();
  return { uri: instance.getUri(), arreter: () => instance.stop() };
}

let mongo = null;
let client = null;
let raison = '';
try {
  mongo = await demarrerMongo();
  client = await MongoClient.connect(mongo.uri, { serverSelectionTimeoutMS: 10_000 });
} catch (err) {
  raison = String(err?.message ?? err).split('\n')[0];
  if (process.env.MONGO_OBLIGATOIRE === '1') throw new Error(`MongoDB indispensable (MONGO_OBLIGATOIRE=1) : ${raison}`);
  console.warn(`AVERTISSEMENT : MongoDB indisponible ici, tests d'intégration sautés (exécutés par la CI) : ${raison}`);
  await mongo?.arreter().catch(() => {});
  mongo = null;
}

const disponible = Boolean(client);
const versionTestee = disponible ? (await client.db('admin').command({ buildInfo: 1 })).version : null;
const majeureTestee = versionTestee ? Number(versionTestee.split('.')[0]) : null;
if (disponible && majeureTestee !== majeureMongoProduction()) {
  console.warn(
    `AVERTISSEMENT : tests d'intégration sur MongoDB ${versionTestee} (compatibilité), production MongoDB ${majeureMongoProduction()} : ` +
      'cette version est vérifiée par la CI (MONGO_VERSION_OBLIGATOIRE=1).',
  );
}
const nomBase = `maths-en-jouant-test-${randomUUID().slice(0, 8)}`;
let db;
let depot;

describe.skipIf(!disponible)('Dépôt MongoDB sur une vraie base', { timeout: 30_000 }, () => {
  beforeAll(async () => {
    db = client.db(nomBase);
    depot = creerDepotMongo(db);
    await depot.initialiser();
    await depot.initialiser(); // idempotent (redémarrage de l'API)
  }, ATTENTE_DEMARRAGE);

  afterAll(async () => {
    await db?.dropDatabase();
    await client?.close();
    await mongo?.arreter();
  });

  const profil = () => randomUUID();

  it('index uniques créés', async () => {
    const index = await db.collection(COLLECTION).indexes();
    expect(index.find((i) => i.key.profilId === 1 && i.key.operation === 1)?.unique).toBe(true);
    const indexReglages = await db.collection(COLLECTION_REGLAGES).indexes();
    expect(indexReglages.find((i) => i.key.profilId === 1)?.unique).toBe(true);
  });

  it('profil inconnu : niveau 1, sans série', async () => {
    const lu = await depot.lire(profil());
    expect(lu.niveaux).toEqual({ addition: 1, soustraction: 1, multiplication: 1, division: 1, dizaines: 1 });
    expect(lu.series.addition).toBeNull();
    expect(lu).not.toHaveProperty('notions');
  });

  it('niveau : upsert puis $max (jamais de rétrogradation), un document par opération', async () => {
    const p = profil();
    expect(await depot.enregistrer(p, 'addition', 2, { niveau: 1, bonnes: 4 })).toBe(2);
    expect(await depot.enregistrer(p, 'addition', 1, { niveau: 2, bonnes: 1 })).toBe(2);
    expect(await depot.enregistrer(p, 'addition', 3, { niveau: 2, bonnes: 5 })).toBe(3);
    await depot.enregistrer(p, 'division', 2, { niveau: 1, bonnes: 5 });
    expect(await db.collection(COLLECTION).countDocuments({ profilId: p })).toBe(2);
    expect((await depot.lire(p)).niveaux).toEqual({ addition: 3, soustraction: 1, multiplication: 1, division: 2, dizaines: 1 });
  });

  it('série : dernière série datée, cumul $inc', async () => {
    const p = profil();
    await depot.enregistrer(p, 'soustraction', 1, { niveau: 1, bonnes: 2, id: randomUUID() });
    await depot.enregistrer(p, 'soustraction', 2, { niveau: 1, bonnes: 5, id: randomUUID() });
    const lu = await depot.lire(p);
    expect(lu.series.soustraction).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(Date.parse(lu.series.soustraction.le)).not.toBeNaN();
    expect(lu.totaux.soustraction).toEqual({ bonnes: 7, exercices: 10 });
  });

  it('niveau : même résultat que le dépôt en mémoire (niveauRetenu) sur une longue suite d’envois', async () => {
    const p = profil();
    const memoire = creerDepotMemoire();
    let graine = 7;
    const hasard = (n) => {
      graine = (graine * 48271) % 2147483647;
      return graine % n;
    };
    for (let i = 1; i <= 60; i += 1) {
      const operation = ['addition', 'division', 'dizaines'][hasard(3)];
      const demande = 1 + hasard(3);
      const reussis = [[], [1], [2], [1, 2]][hasard(4)];
      const serie = hasard(5) === 0 ? undefined : { niveau: 1 + hasard(3), bonnes: hasard(6), numero: i, ...(reussis.length ? { niveauxReussis: reussis } : {}) };
      expect(await depot.enregistrer(p, operation, demande, serie), `envoi ${i}`).toBe(await memoire.enregistrer(p, operation, demande, serie));
    }
    const [lu, attendu] = [await depot.lire(p), await memoire.lire(p)];
    expect(lu.niveaux).toEqual(attendu.niveaux);
    expect(lu.totaux).toEqual(attendu.totaux);
  });

  it('niveau atomique : une seule requête par envoi, envois simultanés jamais écrasés', async () => {
    const appels = [];
    const espion = {
      collection: (nom) => {
        const col = db.collection(nom);
        return new Proxy(col, {
          get: (cible, prop) => (typeof cible[prop] === 'function' ? (...a) => (appels.push(prop), cible[prop](...a)) : cible[prop]),
        });
      },
    };
    const p = profil();
    expect(await creerDepotMongo(espion).enregistrer(p, 'addition', 2, { niveau: 1, bonnes: 5, numero: 1 })).toBe(2);
    expect(appels).toEqual(['findOneAndUpdate']); // ni findOne avant, ni seconde écriture

    // 8 séries réussies au niveau 2 (deux onglets, identifiants distincts) envoyées en même temps :
    // le niveau monte une fois (3), toutes sont comptées. (Des séries numérotées arrivent dans l'ordre : file du client.)
    const niveaux = await Promise.all(
      Array.from({ length: 8 }, () => depot.enregistrer(p, 'addition', 3, { niveau: 2, bonnes: 4, id: randomUUID() })),
    );
    expect(niveaux.every((n) => n === 3)).toBe(true);
    const lu = await depot.lire(p);
    expect(lu.niveaux.addition).toBe(3);
    expect(lu.totaux.addition).toEqual({ bonnes: 5 + 8 * 4, exercices: 45 });
  });

  it('règle de niveau revérifiée : niveau non justifié ignoré', async () => {
    const p = profil();
    expect(await depot.enregistrer(p, 'addition', 3)).toBe(1);
    expect(await depot.enregistrer(p, 'addition', 3, { niveau: 1, bonnes: 3 })).toBe(1);
    expect(await depot.enregistrer(p, 'addition', 3, { niveau: 3, bonnes: 5 })).toBe(1);
    expect(await depot.enregistrer(p, 'addition', 3, { niveau: 1, bonnes: 5 })).toBe(2);
    expect((await depot.lire(p)).niveaux.addition).toBe(2);
  });

  it('même série reçue deux fois (réponse perdue) : comptée une seule fois, niveau pris en compte', async () => {
    const p = profil();
    const id = randomUUID();
    await depot.enregistrer(p, 'multiplication', 1, { niveau: 1, bonnes: 3, id });
    // Renvoi : le filtre idsSeries $ne échoue, l'upsert tente une insertion → E11000 → niveau seul.
    expect(await depot.enregistrer(p, 'multiplication', 1, { niveau: 1, bonnes: 3, id })).toBe(1);
    const id2 = randomUUID();
    expect(await depot.enregistrer(p, 'multiplication', 2, { niveau: 1, bonnes: 4, id: id2 })).toBe(2);
    expect(await depot.enregistrer(p, 'multiplication', 2, { niveau: 1, bonnes: 4, id: id2 })).toBe(2);
    const lu = await depot.lire(p);
    expect(lu.totaux.multiplication).toEqual({ bonnes: 7, exercices: 10 });
    expect(lu.niveaux.multiplication).toBe(2);
  });

  it('identifiants de séries gardés : les 100 derniers seulement ($slice)', async () => {
    const p = profil();
    for (let i = 0; i < IDS_SERIES_GARDES + 3; i += 1) await depot.enregistrer(p, 'addition', 1, { niveau: 1, bonnes: 1, id: randomUUID() });
    const doc = await db.collection(COLLECTION).findOne({ profilId: p, operation: 'addition' });
    expect(doc.idsSeries).toHaveLength(IDS_SERIES_GARDES);
    expect(doc.totaux).toEqual({ bonnes: IDS_SERIES_GARDES + 3, exercices: 5 * (IDS_SERIES_GARDES + 3) });
  });

  it('numéro de série : renvoi jamais recompté, même après plus de 100 séries (un seul entier gardé)', async () => {
    const p = profil();
    for (let numero = 1; numero <= IDS_SERIES_GARDES + 5; numero += 1) {
      await depot.enregistrer(p, 'addition', 1, { niveau: 1, bonnes: 1, numero });
    }
    await depot.enregistrer(p, 'addition', 1, { niveau: 1, bonnes: 1, numero: 1 });
    await Promise.all(Array.from({ length: 4 }, () => depot.enregistrer(p, 'addition', 1, { niveau: 1, bonnes: 1, numero: 200 })));
    const doc = await db.collection(COLLECTION).findOne({ profilId: p, operation: 'addition' });
    expect(doc.totaux).toEqual({ bonnes: IDS_SERIES_GARDES + 6, exercices: 5 * (IDS_SERIES_GARDES + 6) });
    expect(doc.dernierNumero).toBe(200);
    expect(doc.idsSeries).toBeUndefined();
    // nouveau profil (premier envoi) : accepté
    await depot.enregistrer(profil(), 'addition', 1, { niveau: 1, bonnes: 2, numero: 3 });
  });

  it('envoi compacté : séries réussies regroupées rejouées par la base (niveau 1 → 3 en un envoi)', async () => {
    const p = profil();
    const serie = { niveau: 2, bonnes: 4, numero: 2, cumul: { bonnes: 5, exercices: 5 }, niveauxReussis: [1] };
    expect(await depot.enregistrer(p, 'addition', 3, serie)).toBe(3);
    expect(await depot.enregistrer(p, 'soustraction', 2, serie)).toBe(2); // plafond = niveau demandé
    expect(await depot.enregistrer(p, 'division', 3, { ...serie, niveauxReussis: undefined })).toBe(1);
  });

  it('date de la série = date de jeu envoyée ; cumul regroupé ajouté', async () => {
    const p = profil();
    await depot.enregistrer(p, 'division', 1, { niveau: 1, bonnes: 2, numero: 1, le: '2026-12-01T09:00:00.000Z', cumul: { bonnes: 4, exercices: 10 } });
    const lu = await depot.lire(p);
    expect(lu.series.division.le).toBe('2026-12-01T09:00:00.000Z');
    expect(lu.totaux.division).toEqual({ bonnes: 6, exercices: 15 });
  });

  it('clé du profil : première empreinte retenue (même en simultané), sans créer de version de réglages', async () => {
    const p = profil();
    const resultats = await Promise.all(['e1', 'e2', 'e3', 'e1'].map((e) => depot.verifierCle(p, e)));
    const gagnante = (await db.collection(COLLECTION_REGLAGES).findOne({ profilId: p })).empreinteCleParent;
    expect(resultats).toEqual(['e1', 'e2', 'e3', 'e1'].map((e) => e === gagnante));
    expect(await depot.verifierCle(p, gagnante)).toBe(true);
    expect(await depot.lireReglages(p)).toMatchObject({ version: 0 });
    expect(await depot.enregistrerReglages(p, ['addition'], gagnante)).toMatchObject({ version: 1 });
    expect(await depot.enregistrerReglages(p, ['addition'], gagnante === 'e1' ? 'e2' : 'e1')).toBeNull();
  });

  it('envois simultanés : aucun doublon de document ni de série', async () => {
    const p = profil();
    const id = randomUUID();
    await Promise.all(Array.from({ length: 5 }, () => depot.enregistrer(p, 'division', 2, { niveau: 2, bonnes: 4, id })));
    expect(await db.collection(COLLECTION).countDocuments({ profilId: p })).toBe(1);
    expect((await depot.lire(p)).totaux.division).toEqual({ bonnes: 4, exercices: 5 });
  });

  it('réglages : protégés par la première clé, version incrémentée, empreinte jamais renvoyée', async () => {
    const p = profil();
    const cle = empreinteCle('a'.repeat(64));
    expect(await depot.lireReglages(p)).toMatchObject({ operationsActives: ['addition', 'soustraction', 'multiplication', 'division'], version: 0 });
    const r1 = await depot.enregistrerReglages(p, ['addition'], cle);
    expect(r1).toMatchObject({ operationsActives: ['addition'], version: 1 });
    expect(r1).not.toHaveProperty('empreinteCleParent');
    expect(await depot.enregistrerReglages(p, ['division'], empreinteCle('b'.repeat(64)))).toBeNull();
    expect(await depot.enregistrerReglages(p, ['division', 'addition'], cle)).toMatchObject({
      operationsActives: ['addition', 'division'],
      version: 2,
    });
    expect((await depot.lireReglages(p)).operationsActives).toEqual(['addition', 'division']);
  });

  it('album : $inc par autocollant, attribution renvoyée comptée une fois (même en simultané)', async () => {
    const p = profil();
    expect(await depot.lireAlbum(p)).toEqual({ autocollants: {} });
    const id = randomUUID();
    await Promise.all(Array.from({ length: 5 }, () => depot.ajouterAutocollant(p, 'soleil', id)));
    await depot.ajouterAutocollant(p, 'soleil', randomUUID());
    expect(await depot.ajouterAutocollant(p, 'lune', randomUUID())).toEqual({ autocollants: { soleil: 2, lune: 1 } });
    expect(await db.collection('albums').countDocuments({ profilId: p })).toBe(1);
    const index = await db.collection('albums').indexes();
    expect(index.find((i) => i.key.profilId === 1)?.unique).toBe(true);
  });

  it('limites de requêtes : compteur atomique commun (requêtes simultanées), expiration par index TTL', async () => {
    const cle = `album|${randomUUID()}|0`;
    const comptes = await Promise.all(Array.from({ length: 8 }, () => depot.compterRequete(cle, Date.now() + 60_000)));
    expect([...comptes].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const doc = await db.collection(COLLECTION_LIMITES).findOne({ _id: cle });
    expect(doc.n).toBe(8);
    expect(doc.expire).toBeInstanceOf(Date);
    const ttl = (await db.collection(COLLECTION_LIMITES).indexes()).find((i) => i.key.expire === 1);
    expect(ttl?.expireAfterSeconds).toBe(0);
  });

  it('limites de requêtes : deux instances de l’API sur la même base partagent la limite', async () => {
    const limites = { album: { ...LIMITES.album, max: 2 } };
    const instant = Date.now() + 3_600_000; // horloge figée (fenêtre stable), compteur non expiré pendant le test
    const serveurs = [0, 1].map(() => creerApp({ obtenirDepot: () => depot, limites, horloge: () => instant }).listen(0));
    await Promise.all(serveurs.map((s) => new Promise((r) => (s.listening ? r() : s.once('listening', r)))));
    try {
      const p = randomUUID();
      const ajouter = (s) =>
        fetch(`http://127.0.0.1:${s.address().port}/api/profils/${p}/album/soleil`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: randomUUID() }),
        });
      const statuts = [];
      for (const s of [serveurs[0], serveurs[1], serveurs[0], serveurs[1]]) statuts.push((await ajouter(s)).status);
      // les 2 premières acceptées, les suivantes refusées sur les deux instances
      expect(statuts).toEqual([200, 200, 429, 429]);
    } finally {
      serveurs.forEach((s) => s.close());
    }
  });

  it('opérateurs admis (OPERATEURS_4_4_ET_8) : chaque exemple exécuté sur cette base donne le résultat attendu', async () => {
    expect(OPERATEURS_4_4_ET_8.length).toBeGreaterThan(5);
    expect(await verifierOperateurs(db), `MongoDB ${versionTestee}`).toEqual([]);
  });

  it('API complète branchée sur la vraie base : PUT puis GET', async () => {
    const cleNavigateur = randomBytes(32).toString('hex');
    const p = profilDepuisCle(cleNavigateur); // profil dérivé de la clé (partage/profil.js)
    // Profil libre, réservation refusée (clé dont il n'est pas dérivé) : rien n'est écrit.
    expect(await depot.verifierCle(p, empreinteCle('e'.repeat(64)), false)).toBe(false);
    expect(await db.collection(COLLECTION_REGLAGES).countDocuments({ profilId: p })).toBe(0);
    const serveur = creerApp({ obtenirDepot: () => depot }).listen(0);
    await new Promise((r) => serveur.once('listening', r));
    try {
      const url = `http://127.0.0.1:${serveur.address().port}/api/profils/${p}/progression`;
      const cle = { 'X-Cle-Parent': cleNavigateur };
      const rep = await fetch(`${url}/addition`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...cle },
        body: JSON.stringify({ niveau: 2, serie: { niveau: 1, bonnes: 4, id: randomUUID() } }),
      });
      expect(rep.status).toBe(200);
      expect((await fetch(url, { headers: { 'X-Cle-Parent': 'e'.repeat(64) } })).status).toBe(403);
      const lu = await (await fetch(url, { headers: cle })).json();
      expect(lu).toMatchObject({ profilId: p, niveaux: { addition: 2 }, series: { addition: { niveau: 1, bonnes: 4 } }, totaux: { addition: { bonnes: 4, exercices: 5 } } });
    } finally {
      serveur.close();
    }
  });
});

// Base de compatibilité (CI : mongo:4.4 de docker-compose.test.yml) : les exemples d'opérateurs y sont aussi exécutés,
// pour que chaque opérateur admis soit vérifié sur MongoDB 4.4 ET 8 par la machine. MONGO_COMPAT_OBLIGATOIRE=1 (CI)
// exige cette base et une majeure différente de la base principale (4 et 8 vérifiées ensemble).
const uriCompat = process.env.MONGODB_URI_TEST_COMPAT;
if (!uriCompat && process.env.MONGO_COMPAT_OBLIGATOIRE === '1') throw new Error('MONGODB_URI_TEST_COMPAT indispensable (MONGO_COMPAT_OBLIGATOIRE=1)');
if (!uriCompat && disponible) {
  console.warn(
    `AVERTISSEMENT : opérateurs MongoDB exécutés ici sur la seule version ${versionTestee} ; ` +
      'MongoDB 4.4 et 8 sont vérifiés ensemble par la CI (MONGODB_URI_TEST_COMPAT).',
  );
}

describe.skipIf(!uriCompat)('Opérateurs sur la base de compatibilité (MONGODB_URI_TEST_COMPAT)', { timeout: 30_000 }, () => {
  it('chaque exemple d’opérateur donne le même résultat ; majeure différente de la base principale', async () => {
    const compat = await MongoClient.connect(uriCompat, { serverSelectionTimeoutMS: 10_000 });
    const base = compat.db(`maths-en-jouant-compat-${randomUUID().slice(0, 8)}`);
    try {
      const version = (await compat.db('admin').command({ buildInfo: 1 })).version;
      if (process.env.MONGO_COMPAT_OBLIGATOIRE === '1') {
        expect(Number(version.split('.')[0]), `base de compatibilité ${version}`).toBe(4);
        expect(majeureTestee).toBe(majeureMongoProduction());
      }
      expect(await verifierOperateurs(base), `MongoDB ${version}`).toEqual([]);
    } finally {
      await base.dropDatabase().catch(() => {});
      await compat.close();
    }
  });
});

describe('Disponibilité de MongoDB pour les tests d’intégration', () => {
  it('signale clairement un saut', () => {
    if (!disponible) expect(raison).not.toBe('');
    else expect(raison).toBe('');
  });

  it.skipIf(!disponible)('version testée connue ; celle de la production exigée si MONGO_VERSION_OBLIGATOIRE=1 (CI)', () => {
    expect(versionTestee).toMatch(/^\d+\.\d+/);
    if (process.env.MONGO_VERSION_OBLIGATOIRE === '1') expect(majeureTestee).toBe(majeureMongoProduction());
    // Version de compatibilité tolérée en local : jamais plus ancienne que 4.4 (mises à jour par pipeline ≥ 4.2).
    expect(majeureTestee).toBeGreaterThanOrEqual(4);
  });
});
