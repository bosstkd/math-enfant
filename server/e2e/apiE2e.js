// API RÉELLE pour les tests navigateur (client/e2e/apiReelle.e2e.js) : la même application Express (`creerApp`)
// et le même dépôt MongoDB (`creerDepotMongo`, limites de requêtes comprises) que la production, sur une vraie base.
// Lancée par Playwright (client/playwright.config.js, `webServer`) à côté de « vite preview », qui relaie
// <préfixe>api/… vers elle (client/vite.config.js) : les tests qui n'interceptent pas /api/** l'appellent réellement.
// Base : MONGODB_URI_E2E (base existante, ex. conteneur mongo:4.4.29) sinon un mongod temporaire
// (e2e/mongoTemporaire.js : mongodb-memory-server-core figé en MongoDB 4.4.29 ; libssl1.1 : scripts/preparer-mongodb.sh).
// Binaire 4.4 impossible à démarrer (libssl1.1 absente) : ÉCHEC, message en français demandant MONGODB_URI_E2E.
// Autre impossibilité (téléchargement…) : dépôt en mémoire avec avertissement (routes, validation, clé du profil et
// limites restent réelles) ; E2E_MONGO_OBLIGATOIRE=1 → échec.
// Base réelle : version du serveur lue par buildInfo, affichée dans le journal (« Serveur MongoDB des tests e2e :
// 4.4.x ») et exigée en « 4.4. » (verifierVersionServeur) : une autre version fait échouer le démarrage de l'API,
// donc toute la suite Playwright (job CI e2e : conteneur mongo:4.4.29 de scripts/mongo-e2e.sh).
// L'API n'écoute qu'une fois la base prête (Playwright attend /api/sante).
import { pathToFileURL } from 'node:url';
import { creerApp } from '../src/app.js';
import { baseJoignable, connecter, fermer } from '../src/db.js';
import { creerDepotMemoire, creerDepotMongo } from '../src/progression.js';
import { VERSION_MONGO, echecBibliotheque, lancerMongoTemporaire } from './mongoTemporaire.js';

export const PORT_API_E2E = 4180;
export const BASE_E2E = 'maths-en-jouant-e2e';
// Coût bcrypt de l'API des tests navigateur (serveur de test seulement ; la production garde COUT_BCRYPT 12) :
// un hachage au coût 12 prend ~0,6 s sur un cœur libre et l'API e2e, un seul fil Node partagé par tous les
// workers Playwright, les enchaînait jusqu'à faire dépasser 30 s aux parcours « API réelle » sous charge.
export const COUT_HACHAGE_E2E = 4;

const lancerMongoE2e = () => lancerMongoTemporaire({ base: BASE_E2E, variable: 'MONGODB_URI_E2E' });

/** Base des tests : `uri` fournie, sinon mongod 4.4.29 temporaire ; null (dépôt en mémoire) si impossible et non obligatoire (libssl1.1 absente : toujours un échec). */
export async function preparerBase({ uri, obligatoire = false, lancerMongo = lancerMongoE2e, journal = console.warn } = {}) {
  if (uri) return { uri, nature: 'base fournie (MONGODB_URI_E2E)', arreter: async () => {} };
  try {
    const instance = await lancerMongo();
    return { ...instance, nature: 'mongod temporaire (mongodb-memory-server)' };
  } catch (err) {
    if (echecBibliotheque(err)) throw err; // message français de mongoTemporaire.js : MONGODB_URI_E2E à fournir
    if (obligatoire) throw new Error(`MongoDB impossible à lancer pour les tests e2e et E2E_MONGO_OBLIGATOIRE=1 : ${err.message}`);
    journal(`AVERTISSEMENT : MongoDB impossible à lancer (${err.message}) : API e2e sur dépôt en mémoire (E2E_MONGO_OBLIGATOIRE=1 pour l'exiger).`);
    return null;
  }
}

/**
 * Version du serveur MongoDB réellement utilisé (buildInfo) ; erreur si elle ne commence pas par « 4.4. ».
 * Journal par défaut sur stderr : Playwright (webServer) n'affiche que la sortie d'erreur de l'API.
 */
export async function verifierVersionServeur(db, journal = console.error) {
  const { version } = await db.command({ buildInfo: 1 });
  journal(`Serveur MongoDB des tests e2e : ${version} (buildInfo)`);
  if (!String(version).startsWith('4.4.')) throw new Error(`MongoDB ${version} au lieu d'un serveur 4.4 (seule version du dépôt : ${VERSION_MONGO}).`);
  return version;
}

/** Démarre l'API réelle sur `port` (0 = libre) ; renvoie `{ port, nature, arreter }`. */
export async function demarrerApiE2e({ port = PORT_API_E2E, hote = '127.0.0.1', ...options } = {}) {
  const base = await preparerBase(options);
  let depot = creerDepotMemoire();
  let etatBase = async () => false;
  if (base) {
    const db = await connecter(base.uri);
    try {
      await verifierVersionServeur(db, options.journalVersion);
    } catch (err) {
      await fermer().catch(() => {});
      await base.arreter().catch(() => {});
      throw err;
    }
    depot = creerDepotMongo(db);
    await depot.initialiser();
    etatBase = baseJoignable;
  }
  const app = creerApp({ etatBase, obtenirDepot: () => depot, coutHachage: COUT_HACHAGE_E2E });
  const serveur = await new Promise((resoudre, rejeter) => {
    const s = app.listen(port, hote, () => resoudre(s));
    s.on('error', rejeter);
  });
  return {
    port: serveur.address().port,
    nature: base?.nature ?? 'dépôt en mémoire',
    arreter: async () => {
      await new Promise((r) => serveur.close(r));
      await fermer();
      await base?.arreter();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const api = await demarrerApiE2e({
    port: Number(process.env.E2E_PORT_API) || PORT_API_E2E,
    uri: process.env.MONGODB_URI_E2E || undefined,
    obligatoire: process.env.E2E_MONGO_OBLIGATOIRE === '1',
  });
  console.log(`API e2e à l'écoute sur 127.0.0.1:${api.port} (${api.nature})`);
  const arret = async () => {
    await api.arreter().catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', arret);
  process.on('SIGINT', arret);
}
