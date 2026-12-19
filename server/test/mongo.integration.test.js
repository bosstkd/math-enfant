// Intégration avec un vrai serveur MongoDB (aucune fausse collection) :
// - MONGODB_URI_TEST fourni (CI : service « mongo ») → cette base est utilisée ;
// - sinon un mongod temporaire 4.4.29 est lancé par mongodb-memory-server (e2e/mongoTemporaire.js : version figée,
//   binaire téléchargé une fois dans ~/.cache/mongodb-binaries ; libssl1.1 : scripts/preparer-mongodb.sh).
// Binaire 4.4 impossible à démarrer (libssl1.1 absente) : ÉCHEC, message en français demandant MONGODB_URI_TEST.
// Autre impossibilité (téléchargement…) : tests sautés avec avertissement, ou échec si MONGO_OBLIGATOIRE=1.
// Version : celle de la production (FROM mongo:4.4.29 de mongo/Dockerfile, seule version du dépôt) ; une autre version
// est signalée, et refusée si MONGO_VERSION_OBLIGATOIRE=1 (image des tests, CI).
import { randomBytes, randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { versionMongoProduction } from './versionMongo.js';
import { echecBibliotheque, lancerMongoTemporaire } from '../e2e/mongoTemporaire.js';
import { creerApp } from '../src/app.js';
import { COLLECTION_ALBUMS } from '../src/album.js';
import { COLLECTION_PROFILS } from '../src/enfants.js';
import { COLLECTION, COLLECTION_LIMITES, IDS_SERIES_GARDES, creerDepotMemoire, creerDepotMongo, etapeNiveau, niveauRetenu } from '../src/progression.js';
import { CALCUL_JS, CALCUL_MONGO } from '../../partage/niveaux.js';
import { LIMITES } from '../src/limiteur.js';
import { controleVersionServeur } from '../src/versionServeur.js';
import { OPERATEURS_ADMIS, OPTIONS_INDEX_ADMISES, verifierOperateurs } from './operateursMongo.js';
import { COLLECTION_REGLAGES } from '../src/reglages.js';
import { COLLECTION_MIGRATIONS, MIGRATION_DONNEES_SANS_PROFIL } from '../src/migration.js';
import { empreinteCleAncienne, listerAnciensProfils, profilDepuisCleAncienne, rattacherParExploitant } from '../src/rattachement.js';
import { executer as commandeAnciensProgres } from '../src/anciensProgres.js';
import {
  COLLECTION_COMPTES, COLLECTION_REINITIALISATIONS, COLLECTION_SESSIONS, COLLECTION_TENTATIVES, FENETRE_TENTATIVES_MS, NOM_COOKIE,
} from '../src/compte.js';
import { COUT_TESTS, creerProfils, motDePasseTest, ouvrirSession } from './session.js';

const ATTENTE_DEMARRAGE = 600_000; // premier téléchargement du binaire

async function demarrerMongo() {
  if (process.env.MONGODB_URI_TEST) return { uri: process.env.MONGODB_URI_TEST, arreter: async () => {} };
  return lancerMongoTemporaire({ variable: 'MONGODB_URI_TEST' });
}

let mongo = null;
let client = null;
let raison = '';
try {
  mongo = await demarrerMongo();
  client = await MongoClient.connect(mongo.uri, { serverSelectionTimeoutMS: 10_000 });
} catch (err) {
  if (echecBibliotheque(err)) throw err; // message français : MONGODB_URI_TEST vers le conteneur mongo 4.4
  raison = String(err?.message ?? err).split('\n')[0];
  if (process.env.MONGO_OBLIGATOIRE === '1') throw new Error(`MongoDB indispensable (MONGO_OBLIGATOIRE=1) : ${raison}`);
  console.warn(`AVERTISSEMENT : MongoDB indisponible ici, tests d'intégration sautés (exécutés par la CI) : ${raison}`);
  await mongo?.arreter().catch(() => {});
  mongo = null;
}

const disponible = Boolean(client);
// Version lue sur le serveur réellement utilisé (story #216 : préfixe « 4.4. » exigé ci-dessous).
const versionTestee = disponible ? (await client.db('admin').command({ buildInfo: 1 })).version : null;
// Affichée dans le journal (job CI « tests » : conteneur mongo:4.4.29 de docker-compose.test.yml) — story #217.
// process.stdout.write : Vitest masque les console.log des tests réussis.
if (disponible) process.stdout.write(`Serveur MongoDB des tests d'intégration : ${versionTestee} (buildInfo)\n`);
if (disponible && versionTestee !== versionMongoProduction()) {
  console.warn(
    `AVERTISSEMENT : tests d'intégration sur une base ${versionTestee}, production ${versionMongoProduction()} : ` +
      'version exigée par l’image des tests (MONGO_VERSION_OBLIGATOIRE=1).',
  );
}
const nomBase = `maths-en-jouant-test-${randomUUID().slice(0, 8)}`;
let db;
let depot;

// Story #255 : compte parent sur la vraie base (MongoDB 4.4.29) : hachage seul, e-mail en minuscules, sessions et
// tentatives expirées par index TTL, compteur d'échecs atomique et conservé au redémarrage de l'API.
describe.skipIf(!disponible)('Compte parent sur une vraie base', { timeout: 30_000 }, () => {
  let base;
  let dep;
  beforeAll(async () => {
    base = client.db(`${nomBase}-comptes`);
    dep = creerDepotMongo(base);
    await dep.initialiser();
  });
  afterAll(async () => {
    await base?.dropDatabase();
  });

  async function lancer(options = {}) {
    const serveur = creerApp({ obtenirDepot: () => dep, coutHachage: COUT_TESTS, ...options }).listen(0);
    await new Promise((r) => serveur.once('listening', r));
    return { serveur, url: `http://127.0.0.1:${serveur.address().port}` };
  }
  const poster = (url, chemin, corps, entetes = {}) =>
    fetch(`${url}${chemin}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...entetes }, body: JSON.stringify(corps) });

  it('index unique sur l’e-mail ; index TTL (expireAfterSeconds 0) sur sessions et tentatives', async () => {
    const comptes = await base.collection(COLLECTION_COMPTES).indexes();
    expect(comptes.find((i) => i.key.email === 1)?.unique).toBe(true);
    for (const nom of [COLLECTION_SESSIONS, COLLECTION_TENTATIVES, COLLECTION_REINITIALISATIONS]) {
      const ttl = (await base.collection(nom).indexes()).find((i) => i.key.expire === 1);
      expect(ttl?.expireAfterSeconds, nom).toBe(0);
    }
  });

  it('création, connexion, session enregistrée 30 jours, déconnexion : rien en clair dans la base', async () => {
    const { serveur, url } = await lancer();
    try {
      const motDePasse = motDePasseTest();
      expect((await poster(url, '/api/compte', { email: '  Parent.Mongo@Exemple.FR ', motDePasse })).status).toBe(200);
      const compte = await base.collection(COLLECTION_COMPTES).findOne({ email: 'parent.mongo@exemple.fr' });
      expect(compte.hash).toMatch(new RegExp(`^\\$2[aby]\\$0${COUT_TESTS}\\$`));
      expect(JSON.stringify(await base.collection(COLLECTION_COMPTES).find().toArray())).not.toContain(motDePasse);
      const connexion = await poster(url, '/api/session', { email: 'parent.mongo@exemple.fr', motDePasse });
      expect(connexion.status).toBe(200);
      const cookie = connexion.headers.get('set-cookie').split(';')[0];
      const [session] = await base.collection(COLLECTION_SESSIONS).find({ email: 'parent.mongo@exemple.fr' }).toArray();
      expect(session.compteId).toBe(String(compte._id));
      expect(session.expire.getTime() - Date.now()).toBeGreaterThan(29.9 * 24 * 3600 * 1000);
      expect(cookie.startsWith(`${NOM_COOKIE}=`)).toBe(true);
      expect(session._id).not.toBe(cookie.slice(NOM_COOKIE.length + 1).split('.')[0]); // seule l'empreinte est stockée
      expect((await fetch(`${url}/api/session`, { headers: { cookie } })).status).toBe(200);
      expect((await fetch(`${url}/api/session`, { method: 'DELETE', headers: { cookie } })).status).toBe(204);
      expect(await base.collection(COLLECTION_SESSIONS).countDocuments({ _id: session._id })).toBe(0);
      expect((await fetch(`${url}/api/session`, { headers: { cookie } })).status).toBe(401);
    } finally {
      serveur.close();
    }
  });

  // Story #282 : mot de passe oublié — lien à usage unique (empreinte seule en base), sessions du compte fermées.
  it('mot de passe oublié : lien unique (empreinte), consommé une fois, nouveau mot de passe, sessions fermées', async () => {
    const envoyes = [];
    const { serveur, url } = await lancer({ courrier: { mode: 'test', envoyer: async (m) => void envoyes.push(m) } });
    try {
      const email = `oubli-${randomUUID()}@exemple.fr`;
      const ancien = motDePasseTest();
      await poster(url, '/api/compte', { email, motDePasse: ancien });
      const cookie = (await poster(url, '/api/session', { email, motDePasse: ancien })).headers.get('set-cookie').split(';')[0];
      expect((await poster(url, '/api/compte/reinitialisation', { email })).status).toBe(200);
      await new Promise((r) => setImmediate(r));
      const jeton = new URL(envoyes[0].texte.split('\n').find((l) => l.startsWith('http'))).searchParams.get('reinitialisation');
      const [lien] = await base.collection(COLLECTION_REINITIALISATIONS).find({ email }).toArray();
      expect(lien.expire.getTime() - lien.creeLe.getTime()).toBe(30 * 60 * 1000);
      expect(JSON.stringify(lien)).not.toContain(jeton);
      const nouveau = motDePasseTest();
      expect((await poster(url, '/api/compte/mot-de-passe', { jeton, motDePasse: nouveau })).status).toBe(200);
      expect(await base.collection(COLLECTION_REINITIALISATIONS).countDocuments({ email })).toBe(0);
      expect((await poster(url, '/api/compte/mot-de-passe', { jeton, motDePasse: nouveau })).status).toBe(400);
      expect((await fetch(`${url}/api/session`, { headers: { cookie } })).status).toBe(401);
      expect((await poster(url, '/api/session', { email, motDePasse: ancien })).status).toBe(401);
      expect((await poster(url, '/api/session', { email, motDePasse: nouveau })).status).toBe(200);
    } finally {
      serveur.close();
    }
  });

  it('5 échecs → 429, compteur gardé par MongoDB après redémarrage de l’API, repart après 15 minutes', async () => {
    let t = Date.now();
    const horloge = () => t;
    const email = `bloque-${randomUUID()}@exemple.fr`;
    const motDePasse = motDePasseTest();
    let { serveur, url } = await lancer({ horloge });
    await poster(url, '/api/compte', { email, motDePasse });
    try {
      for (let i = 0; i < 3; i++) expect((await poster(url, '/api/session', { email, motDePasse: 'mauvais-mdp' })).status).toBe(401);
      serveur.close();
      ({ serveur, url } = await lancer({ horloge })); // redémarrage : nouvelle application, même base
      for (let i = 0; i < 2; i++) expect((await poster(url, '/api/session', { email, motDePasse: 'mauvais-mdp' })).status).toBe(401);
      expect((await poster(url, '/api/session', { email, motDePasse })).status).toBe(429);
      const [doc] = await base.collection(COLLECTION_TENTATIVES).find({ echecs: 5 }).toArray();
      expect(JSON.stringify(doc)).not.toContain(email); // clé = empreinte de l'e-mail et de l'adresse
      t += FENETRE_TENTATIVES_MS + 1; // fenêtre échue (le nettoyage TTL de MongoDB peut ne pas être encore passé)
      expect((await poster(url, '/api/session', { email, motDePasse: 'mauvais-mdp' })).status).toBe(401);
      expect((await poster(url, '/api/session', { email, motDePasse })).status).toBe(200);
    } finally {
      serveur.close();
    }
  });

  it('échecs simultanés comptés exactement (une seule requête atomique)', async () => {
    const cle = `simultanes-${randomUUID()}`;
    const maintenant = new Date();
    const fin = new Date(maintenant.getTime() + FENETRE_TENTATIVES_MS);
    const resultats = await Promise.all(Array.from({ length: 8 }, () => dep.noterEchec(cle, maintenant, fin)));
    expect(resultats.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect((await dep.lireTentatives(cle)).expire.getTime()).toBe(fin.getTime());
    // fenêtre échue : le compteur repart à 1 avec une nouvelle fin
    const plusTard = new Date(fin.getTime() + 1);
    const nouvelleFin = new Date(plusTard.getTime() + FENETRE_TENTATIVES_MS);
    expect(await dep.noterEchec(cle, plusTard, nouvelleFin)).toBe(1);
    expect((await dep.lireTentatives(cle)).expire.getTime()).toBe(nouvelleFin.getTime());
  });
});

// Story #256 : profils d'enfants sur la vraie base : 6 au plus, suppression en cascade de toutes leurs données.
describe.skipIf(!disponible)('Profils d’enfants sur une vraie base', { timeout: 30_000 }, () => {
  let base;
  let dep;
  beforeAll(async () => {
    base = client.db(`${nomBase}-enfants`);
    dep = creerDepotMongo(base);
    await dep.initialiser();
  });
  afterAll(async () => {
    await base?.dropDatabase();
  });

  it('index unique { compteId, place } ; création limitée à 6 profils par compte, même en parallèle', async () => {
    expect((await base.collection(COLLECTION_PROFILS).indexes()).find((i) => i.key.compteId === 1 && i.key.place === 1)?.unique).toBe(true);
    const crees = await Promise.all(Array.from({ length: 9 }, (_, i) => dep.creerProfil('compte-a', `Enfant ${i}`, 'chat')));
    expect(crees.filter(Boolean)).toHaveLength(6);
    while ((await dep.listerProfils('compte-a')).length < 6) await dep.creerProfil('compte-a', 'Encore', 'chien');
    expect(await dep.creerProfil('compte-a', 'Septième', 'chat')).toBeNull();
    expect(await base.collection(COLLECTION_PROFILS).countDocuments({ compteId: 'compte-a' })).toBe(6);
    expect(await dep.creerProfil('compte-b', 'Autre', 'chat')).toMatchObject({ surnom: 'Autre', avatarId: 'chat' });
  });

  it('renommage limité au compte propriétaire ; suppression : progression, album et réglages effacés', async () => {
    const { id } = await dep.creerProfil('compte-c', 'Lou', 'chat');
    const garde = await dep.creerProfil('compte-c', 'Sam', 'chien');
    expect(await dep.modifierProfil(id, 'compte-x', { surnom: 'Pirate' })).toBeNull();
    expect(await dep.modifierProfil(id, 'compte-c', { surnom: 'Loulou', avatarId: 'panda' })).toEqual({ id, surnom: 'Loulou', avatarId: 'panda' });
    for (const p of [id, garde.id]) {
      await dep.enregistrer(p, 'addition', 2, { niveau: 1, bonnes: 5, numero: 1 });
      await dep.enregistrer(p, 'multiplication', 1, { niveau: 1, bonnes: 3, numero: 2 });
      await dep.enregistrerReglages(p, ['addition'], false);
      await dep.ajouterAutocollant(p, 'soleil', randomUUID());
    }
    expect(await dep.supprimerProfil(id, 'compte-x')).toBe(false);
    expect(await dep.supprimerProfil(id, 'compte-c')).toBe(true);
    for (const nom of [COLLECTION, COLLECTION_ALBUMS, COLLECTION_REGLAGES]) {
      expect(await base.collection(nom).countDocuments({ profilId: id }), nom).toBe(0);
      expect(await base.collection(nom).countDocuments({ profilId: garde.id }), nom).toBeGreaterThan(0);
    }
    expect(await base.collection(COLLECTION_PROFILS).countDocuments({ _id: id })).toBe(0);
    expect(await dep.lireProfil(id)).toBeNull();
    expect((await dep.listerProfils('compte-c')).map((p) => p.id)).toEqual([garde.id]);
  });
});

// Story #258 : données d'avant les profils d'enfants rattachées une fois au premier profil du premier compte, sur la
// vraie base (index uniques compris), sans aucun document effacé.
describe.skipIf(!disponible)('Migration des données sans profil sur une vraie base', { timeout: 30_000 }, () => {
  let base;
  let dep;
  beforeAll(async () => {
    base = client.db(`${nomBase}-migration`);
    dep = creerDepotMongo(base);
    await dep.initialiser();
  });
  afterAll(async () => {
    await base?.dropDatabase();
  });

  const compter = async () => {
    const comptes = {};
    for (const nom of [COLLECTION, COLLECTION_ALBUMS, COLLECTION_REGLAGES]) comptes[nom] = await base.collection(nom).countDocuments({});
    return comptes;
  };

  it('une seule fois, au premier profil du premier compte ; relancée sans effet ; même nombre de documents', async () => {
    // deux anciens profils d'appareil (le plus récent gagne en cas de conflit), plus un document sans profilId
    const ancien = randomUUID();
    const recent = randomUUID();
    await dep.enregistrer(ancien, 'addition', 1, { niveau: 1, bonnes: 1, numero: 1 });
    await dep.enregistrer(ancien, 'division', 2, { niveau: 1, bonnes: 5, numero: 2 });
    await dep.ajouterAutocollant(ancien, 'lune', randomUUID());
    await new Promise((r) => setTimeout(r, 5));
    await dep.enregistrer(recent, 'addition', 2, { niveau: 1, bonnes: 4, numero: 1 });
    await dep.enregistrerReglages(recent, ['multiplication'], false);
    await base.collection(COLLECTION_ALBUMS).insertOne({ autocollants: { etoile: 1 } });
    const avant = await compter();
    expect(await dep.compterDocuments()).toEqual(avant);
    expect(await dep.migrerDonneesSansProfil()).toEqual({ etat: 'en-attente', profilId: null });

    expect(await dep.creerCompte('premier@exemple.fr', 'h')).toBe(true);
    expect(await dep.creerCompte('second@exemple.fr', 'h')).toBe(true);
    const premierCompte = (await dep.lireCompte('premier@exemple.fr')).id;
    const second = (await dep.lireCompte('second@exemple.fr')).id;
    await dep.creerProfil(second, 'Autre', 'chien');
    expect((await dep.migrerDonneesSansProfil()).etat).toBe('en-attente');
    const cible = (await dep.creerProfil(premierCompte, 'Lou', 'chat')).id;
    await dep.creerProfil(premierCompte, 'Sam', 'panda');

    const r = await dep.migrerDonneesSansProfil();
    expect(r).toMatchObject({ etat: 'faite', profilId: cible });
    expect(r.bilan[COLLECTION]).toEqual({ deplaces: 2, gardes: 1 });
    const lu = await dep.lire(cible);
    expect(lu.niveaux).toMatchObject({ addition: 2, division: 2 });
    expect(lu.totaux.addition).toEqual({ bonnes: 4, exercices: 5 });
    expect((await dep.lireReglages(cible)).operationsActives).toEqual(['multiplication']);
    expect((await dep.lireAlbum(cible)).autocollants).toEqual({ lune: 1 }); // le plus récent ; l'autre gardé
    expect((await base.collection(COLLECTION).findOne({ profilId: ancien, operation: 'addition' })).totaux.bonnes).toBe(1);
    expect(await base.collection(COLLECTION).findOne({ profilId: cible, operation: 'division' })).toMatchObject({ profilIdOrigine: ancien });
    expect(await compter()).toEqual(avant);
    expect(await base.collection(COLLECTION_MIGRATIONS).findOne({ _id: MIGRATION_DONNEES_SANS_PROFIL })).toMatchObject({ profilId: cible });

    // relancée (démarrage de l'API, création d'un autre profil, script) : aucun effet
    expect(await dep.migrerDonneesSansProfil()).toMatchObject({ etat: 'deja-faite', profilId: cible });
    await Promise.all([dep.migrerDonneesSansProfil(), dep.migrerDonneesSansProfil()]);
    expect(await compter()).toEqual(avant);
    expect(await dep.lire(cible)).toEqual(lu);
    expect(await base.collection(COLLECTION_MIGRATIONS).countDocuments({})).toBe(1);
  });
});

describe.skipIf(!disponible)('Rattachement des anciens progrès sur une vraie base (story #298)', { timeout: 30_000 }, () => {
  let base;
  let dep;
  beforeAll(async () => {
    base = client.db(`${nomBase}-rattachement`);
    dep = creerDepotMongo(base);
    await dep.initialiser();
  });
  afterAll(async () => {
    await base?.dropDatabase();
  });

  it('preuve par la clé (dérivée ou empreinte de l’ancien serveur), fusion sans écrasement, une seule fois même en parallèle', async () => {
    const compte = `parent-${randomUUID()}@exemple.fr`;
    await dep.creerCompte(compte, 'h');
    const cible = (await dep.creerProfil((await dep.lireCompte(compte)).id, 'Lou', 'chat')).id;
    await dep.enregistrer(cible, 'addition', 1, { niveau: 1, bonnes: 3, numero: 1, le: '2026-12-10T10:00:00.000Z' });
    await dep.ajouterAutocollant(cible, 'soleil', randomUUID());
    await dep.enregistrerReglages(cible, ['addition'], true);

    // ancien profil à identifiant aléatoire protégé par sa clé (document de réglages de l'ancien serveur)
    const cle = randomBytes(32).toString('hex');
    const ancien = randomUUID();
    await dep.enregistrer(ancien, 'addition', 2, { niveau: 1, bonnes: 5, numero: 1, le: '2026-11-01T10:00:00.000Z' });
    await dep.enregistrer(ancien, 'division', 1, { niveau: 1, bonnes: 2, numero: 2, le: '2026-11-01T10:00:00.000Z' });
    await dep.ajouterAutocollant(ancien, 'soleil', randomUUID());
    await dep.ajouterAutocollant(ancien, 'lune', randomUUID());
    await base.collection(COLLECTION_REGLAGES).insertOne({ profilId: ancien, operationsActives: ['division'], empreinteCleParent: empreinteCleAncienne(cle) });

    expect(await dep.rattacherAncienProfil({ cible, ancien, cle: randomBytes(32).toString('hex') })).toEqual({ etat: 'preuve-refusee' });
    expect(await dep.rattacherAncienProfil({ cible, ancien: cible, cle })).toEqual({ etat: 'profil-actuel' });
    const resultats = await Promise.all([1, 2].map(() => dep.rattacherAncienProfil({ cible, ancien, cle })));
    const total = (r) => (r.bilan ? Object.values(r.bilan).reduce((a, b) => a + b, 0) : 0);
    expect(resultats.reduce((n, r) => n + total(r), 0)).toBe(4);
    const lu = await dep.lire(cible);
    expect(lu.niveaux).toMatchObject({ addition: 2, division: 1 });
    expect(lu.totaux.addition).toEqual({ bonnes: 8, exercices: 10 });
    expect(lu.series.addition).toMatchObject({ niveau: 1, bonnes: 3 }); // la plus récente
    expect(lu.series.division).toMatchObject({ niveau: 1, bonnes: 2 });
    expect((await dep.lireAlbum(cible)).autocollants).toEqual({ soleil: 2, lune: 1 });
    expect((await dep.lireReglages(cible)).operationsActives).toEqual(['addition']);
    for (const nom of [COLLECTION, COLLECTION_ALBUMS, COLLECTION_REGLAGES]) expect(await base.collection(nom).countDocuments({ profilId: ancien })).toBe(0);
    expect(await dep.rattacherAncienProfil({ cible, ancien, cle })).toEqual({ etat: 'preuve-refusee' }); // preuve partie avec les réglages

    // identifiant dérivé de la clé : accepté sans document de réglages ; réglages adoptés si la cible n'en a pas
    const cle2 = randomBytes(32).toString('hex');
    const derive = profilDepuisCleAncienne(cle2);
    const autre = (await dep.creerProfil((await dep.lireCompte(compte)).id, 'Sam', 'panda')).id;
    await dep.enregistrerReglages(derive, ['multiplication'], false);
    await dep.enregistrer(derive, 'dizaines', 1, { niveau: 1, bonnes: 4, numero: 1 });
    expect(await dep.rattacherAncienProfil({ cible: autre, ancien: derive, cle: cle2 })).toMatchObject({ etat: 'fait' });
    expect(await dep.lireReglages(autre)).toMatchObject({ operationsActives: ['multiplication'], sons: false, version: 1 });
    expect((await dep.lire(autre)).totaux.dizaines).toEqual({ bonnes: 4, exercices: 5 });
    expect(await dep.rattacherAncienProfil({ cible: autre, ancien: derive, cle: cle2 })).toEqual({ etat: 'aucune-donnee' });
  });

  // Story #322 : appareil sans clé → l'exploitant liste puis rattache depuis le serveur (src/anciensProgres.js).
  it('Rattachement par l’exploitant sur une vraie base : lister, rattacher sans clé, profil actuel jamais touché', async () => {
    const compte = `exploitant-${randomUUID()}@exemple.fr`;
    await dep.creerCompte(compte, 'h');
    const cible = (await dep.creerProfil((await dep.lireCompte(compte)).id, 'Noa', 'chat')).id;
    await dep.enregistrer(cible, 'addition', 1, { niveau: 1, bonnes: 2, numero: 1, le: '2026-12-10T10:00:00.000Z' });
    const ancien = randomUUID();
    await dep.enregistrer(ancien, 'addition', 3, { niveau: 1, bonnes: 5, numero: 1, le: '2026-10-01T10:00:00.000Z' });
    await dep.ajouterAutocollant(ancien, 'lune', randomUUID());

    const liste = await listerAnciensProfils(dep);
    expect(liste.find((a) => a.ancienProfil === ancien)).toMatchObject({ niveaux: { addition: 2 }, calculs: 5, autocollants: 1 });
    expect(liste.some((a) => a.ancienProfil === cible)).toBe(false);
    expect(await rattacherParExploitant(dep, { ancien: cible, cible })).toEqual({ etat: 'profil-actuel' });
    const lignes = [];
    expect(await commandeAnciensProgres(['rattacher', ancien, cible], { depot: dep, ecrire: (l) => lignes.push(l) })).toBe(0);
    expect(lignes.join('\n')).toContain('progressions 1, albums 1');
    const lu = await dep.lire(cible);
    expect(lu.niveaux.addition).toBe(2);
    expect(lu.totaux.addition).toEqual({ bonnes: 7, exercices: 10 });
    expect((await dep.lireAlbum(cible)).autocollants).toEqual({ lune: 1 });
    for (const nom of [COLLECTION, COLLECTION_ALBUMS]) expect(await base.collection(nom).countDocuments({ profilId: ancien })).toBe(0);
    expect((await listerAnciensProfils(dep)).some((a) => a.ancienProfil === ancien)).toBe(false);
  });
});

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

  it('envois simultanés : aucun doublon de document ni de série', async () => {
    const p = profil();
    const id = randomUUID();
    await Promise.all(Array.from({ length: 5 }, () => depot.enregistrer(p, 'division', 2, { niveau: 2, bonnes: 4, id })));
    expect(await db.collection(COLLECTION).countDocuments({ profilId: p })).toBe(1);
    expect((await depot.lire(p)).totaux.division).toEqual({ bonnes: 4, exercices: 5 });
  });

  it('réglages : par profil, version incrémentée (même en simultané)', async () => {
    const p = profil();
    expect(await depot.lireReglages(p)).toMatchObject({ operationsActives: ['addition', 'soustraction', 'multiplication', 'division'], version: 0 });
    const r1 = await depot.enregistrerReglages(p, ['addition']);
    expect(r1).toMatchObject({ operationsActives: ['addition'], version: 1 });
    const simultanes = profil();
    await Promise.all(Array.from({ length: 4 }, () => depot.enregistrerReglages(simultanes, ['division'])));
    expect(await depot.lireReglages(simultanes)).toMatchObject({ version: 4 });
    expect(await db.collection(COLLECTION_REGLAGES).countDocuments({ profilId: simultanes })).toBe(1);
    expect(await depot.enregistrerReglages(p, ['division', 'addition'])).toMatchObject({
      operationsActives: ['addition', 'division'],
      version: 2,
    });
    expect((await depot.lireReglages(p)).operationsActives).toEqual(['addition', 'division']);
    // réglage « Sons » (story #232) : autorisés par défaut, coupés par le parent, gardés si absents
    expect((await depot.lireReglages(p)).sons).toBe(true);
    expect(await depot.enregistrerReglages(p, ['addition'], false)).toMatchObject({ sons: false, version: 3 });
    expect(await depot.enregistrerReglages(p, ['division'])).toMatchObject({ sons: false, version: 4 });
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
    const secretSession = randomBytes(32).toString('hex'); // SESSION_SECRET commun aux instances
    const serveurs = [0, 1].map(() =>
      creerApp({ obtenirDepot: () => depot, limites, horloge: () => instant, secretSession, coutHachage: COUT_TESTS }).listen(0),
    );
    await Promise.all(serveurs.map((s) => new Promise((r) => (s.listening ? r() : s.once('listening', r)))));
    try {
      const cookie = await ouvrirSession(`http://127.0.0.1:${serveurs[0].address().port}`);
      const [p] = await creerProfils(`http://127.0.0.1:${serveurs[0].address().port}`, cookie, 1);
      const ajouter = (s) =>
        fetch(`http://127.0.0.1:${s.address().port}/api/profils/${p}/album/soleil`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', cookie },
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

  // Story #216 : index, règle de niveau (etapeNiveau) et opérations élémentaires CALCUL_MONGO exécutés par le serveur
  // MongoDB réellement utilisé (4.4.29), jamais par le dépôt en mémoire ni par le mini-évaluateur des tests unitaires.
  it('index créés sans erreur au démarrage sur une base neuve, sans collation ni option hors OPTIONS_INDEX_ADMISES', async () => {
    const neuve = client.db(`${nomBase}-index`);
    try {
      await creerDepotMongo(neuve).initialiser();
      const attendus = {
        [COLLECTION]: 2,
        [COLLECTION_REGLAGES]: 2,
        [COLLECTION_ALBUMS]: 2,
        [COLLECTION_LIMITES]: 2,
        [COLLECTION_COMPTES]: 2,
        [COLLECTION_SESSIONS]: 3,
        [COLLECTION_TENTATIVES]: 2,
        [COLLECTION_REINITIALISATIONS]: 3,
      }; // _id + index déclarés (sessions et reinitialisations : TTL expire + compteId)
      for (const [nom, nombre] of Object.entries(attendus)) {
        const index = await neuve.collection(nom).indexes();
        expect(index, nom).toHaveLength(nombre);
        for (const i of index) {
          expect(i, `${nom}.${i.name}`).not.toHaveProperty('collation');
          const options = Object.keys(i).filter((k) => !['v', 'key', 'name', 'ns'].includes(k));
          expect(options.filter((o) => !OPTIONS_INDEX_ADMISES.includes(o)), `${nom}.${i.name}`).toEqual([]);
        }
      }
      const collections = await neuve.listCollections().toArray();
      for (const c of collections) expect(c.type, c.name).toBe('collection'); // ni vue ni collection spécialisée
      expect(collections.every((c) => !c.options?.collation)).toBe(true);
    } finally {
      await neuve.dropDatabase();
    }
  });

  it('etapeNiveau (mise à jour par pipeline) évaluée par la base = niveauRetenu, pour tout niveau enregistré, demandé et série', async () => {
    const col = db.collection(`etape-niveau-${randomUUID().slice(0, 8)}`);
    const series = [
      undefined,
      ...[1, 2, 3].flatMap((niveau) =>
        [0, 3, 4, 5].flatMap((bonnes) => [undefined, [1], [2], [1, 2], [2, 1, 3]].map((niveauxReussis) => ({ niveau, bonnes, niveauxReussis }))),
      ),
    ];
    const cas = [];
    for (let demande = 1; demande <= 3; demande += 1) for (const serie of series) cas.push({ demande, serie });
    const stockes = [1, 2, 3, 9, 'deux', undefined];
    await col.insertMany(
      cas.flatMap((_, i) => stockes.filter((n) => n !== undefined).map((niveau) => ({ _id: `${i}|${niveau}`, cas: i, niveau }))),
    );
    try {
      await Promise.all(
        cas.map(async ({ demande, serie }, i) => {
          await col.updateMany({ cas: i }, [etapeNiveau(demande, serie)]);
          // Document absent : upsert par pipeline, comme le premier envoi d'un profil (findOneAndUpdate du dépôt).
          await col.findOneAndUpdate({ _id: `${i}|absent` }, [etapeNiveau(demande, serie), { $set: { cas: i } }], { upsert: true });
        }),
      );
      const docs = await col.find().toArray();
      expect(docs).toHaveLength(cas.length * stockes.length);
      for (const d of docs) {
        const [i, stocke] = d._id.split('|');
        const brut = stocke === 'absent' ? undefined : Number.isNaN(Number(stocke)) ? stocke : Number(stocke);
        const { demande, serie } = cas[Number(i)];
        expect(d.niveau, JSON.stringify({ stocke: brut, demande, serie })).toBe(niveauRetenu(brut, demande, serie));
      }
    } finally {
      await col.drop();
    }
  });

  it('opérations élémentaires CALCUL_MONGO ($cond, $in, $lte, $max, $let) évaluées par la base = CALCUL_JS', async () => {
    const col = db.collection(`calcul-mongo-${randomUUID().slice(0, 8)}`);
    const valeurs = [undefined, null, 0, 1, 2, 3, 4, 2.5, '2'];
    const docs = [];
    valeurs.forEach((x, i) => docs.push({ _id: `x${i}`, ...(x === undefined ? {} : { x }) }));
    for (const a of [1, 2, 3]) for (const b of [1, 2, 3]) for (const c of [true, false]) docs.push({ _id: `${a}${b}${c}`, a, b, c });
    await col.insertMany(docs);
    try {
      await col.updateMany({}, [
        {
          $set: {
            niveauLu: CALCUL_MONGO.niveauLu('$x'),
            auPlus: CALCUL_MONGO.auPlus('$a', '$b'),
            max: CALCUL_MONGO.max('$a', '$b'),
            si: CALCUL_MONGO.si('$c', '$a', '$b'),
            avec: CALCUL_MONGO.avec('$a', (v) => CALCUL_MONGO.max(v, '$b')),
          },
        },
      ]);
      const lus = await col.find().toArray();
      expect(lus).toHaveLength(docs.length);
      for (const d of lus) {
        const quoi = JSON.stringify(d);
        if (d._id.startsWith('x')) {
          expect(d.niveauLu, quoi).toBe(CALCUL_JS.niveauLu(d.x));
          continue;
        }
        expect(d.auPlus, quoi).toBe(CALCUL_JS.auPlus(d.a, d.b));
        expect(d.max, quoi).toBe(CALCUL_JS.max(d.a, d.b));
        expect(d.si, quoi).toBe(CALCUL_JS.si(d.c, d.a, d.b));
        expect(d.avec, quoi).toBe(CALCUL_JS.avec(d.a, (v) => CALCUL_JS.max(v, d.b)));
      }
    } finally {
      await col.drop();
    }
  });

  it('opérateurs admis (OPERATEURS_ADMIS) : chaque exemple exécuté sur cette base donne le résultat attendu', async () => {
    expect(OPERATEURS_ADMIS.length).toBeGreaterThan(5);
    expect(await verifierOperateurs(db), `MongoDB ${versionTestee}`).toEqual([]);
  });

  // Story #225 : rôle de l'ancien service mongo-compat (même image) repris ici : exemples rejoués dans une base neuve,
  // sans index ni données des autres tests.
  it('opérateurs admis : mêmes résultats dans une base neuve du même serveur', async () => {
    const neuve = client.db(`maths-en-jouant-operateurs-${randomUUID().slice(0, 8)}`);
    try {
      expect(await neuve.listCollections().toArray()).toEqual([]);
      expect(await verifierOperateurs(neuve), `MongoDB ${versionTestee}`).toEqual([]);
    } finally {
      await neuve.dropDatabase().catch(() => {});
    }
  });

  it('API complète branchée sur la vraie base : PUT puis GET, profil d’un autre compte refusé (403)', async () => {
    const serveur = creerApp({ obtenirDepot: () => depot, coutHachage: COUT_TESTS }).listen(0);
    await new Promise((r) => serveur.once('listening', r));
    try {
      const base = `http://127.0.0.1:${serveur.address().port}`;
      const cookie = await ouvrirSession(base);
      const [p] = await creerProfils(base, cookie, 1);
      const url = `${base}/api/profils/${p}/progression`;
      const rep = await fetch(`${url}/addition`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ niveau: 2, serie: { niveau: 1, bonnes: 4, id: randomUUID() } }),
      });
      expect(rep.status).toBe(200);
      const autre = await ouvrirSession(base);
      expect((await fetch(url, { headers: { cookie: autre } })).status).toBe(403);
      const lu = await (await fetch(url, { headers: { cookie } })).json();
      expect(lu).toMatchObject({ profilId: p, niveaux: { addition: 2 }, series: { addition: { niveau: 1, bonnes: 4 } }, totaux: { addition: { bonnes: 4, exercices: 5 } } });
    } finally {
      serveur.close();
    }
  });
});

describe('Disponibilité de MongoDB pour les tests d’intégration', () => {
  it('signale clairement un saut', () => {
    if (!disponible) expect(raison).not.toBe('');
    else expect(raison).toBe('');
  });

  // Story #216 : le serveur réellement utilisé (buildInfo().version) est un MongoDB 4.4, toujours exigé.
  it.skipIf(!disponible)('buildInfo().version du serveur réellement utilisé commence par « 4.4. »', () => {
    expect(versionTestee.startsWith('4.4.'), `MongoDB ${versionTestee} au lieu d’un serveur 4.4`).toBe(true);
  });

  it.skipIf(!disponible)('version testée connue ; celle de la production exigée si MONGO_VERSION_OBLIGATOIRE=1 (image des tests)', () => {
    expect(versionTestee).toMatch(/^\d+\.\d+/);
    if (process.env.MONGO_VERSION_OBLIGATOIRE === '1') expect(versionTestee).toBe(versionMongoProduction());
    // mongod temporaire (sans MONGODB_URI_TEST) : toujours la version figée, jamais un binaire récent.
    if (!process.env.MONGODB_URI_TEST) expect(versionTestee).toBe(versionMongoProduction());
  });

  // Story #225 : garde-fou de la dette « MongoDB 4.4 en fin de vie », sur la version lue comme le fait index.js.
  // versionTestee = buildInfo lu sur le serveur réel au chargement du fichier.
  it.skipIf(!disponible)('serveur réel (4.4) : API refusée avec MISE_EN_PRODUCTION=1, avertissement sinon', () => {
    expect(controleVersionServeur(versionTestee, { MISE_EN_PRODUCTION: '1' }).niveau).toBe('refus');
    expect(controleVersionServeur(versionTestee, {}).niveau).toBe('avertissement');
  });
});
