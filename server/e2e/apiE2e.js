// API RÉELLE pour les tests navigateur (client/e2e/apiReelle.e2e.js) : la même application Express (`creerApp`)
// et le même dépôt MongoDB (`creerDepotMongo`, limites de requêtes comprises) que la production, sur une vraie base.
// Lancée par Playwright (client/playwright.config.js, `webServer`) à côté de « vite preview », qui relaie
// <préfixe>api/… vers elle (client/vite.config.js) : les tests qui n'interceptent pas /api/** l'appellent réellement.
// Base : MONGODB_URI_E2E (base existante) sinon un mongod temporaire (mongodb-memory-server-core, version de
// production ; CPU sans AVX : variables de scripts/preparer-mongodb.sh). Impossible : dépôt en mémoire avec
// avertissement (routes, validation, clé du profil et limites restent réelles) ; E2E_MONGO_OBLIGATOIRE=1 → échec.
// L'API n'écoute qu'une fois la base prête (Playwright attend /api/sante).
import { pathToFileURL } from 'node:url';
import { creerApp } from '../src/app.js';
import { baseJoignable, connecter, fermer } from '../src/db.js';
import { creerDepotMemoire, creerDepotMongo } from '../src/progression.js';

export const PORT_API_E2E = 4180;
export const BASE_E2E = 'maths-en-jouant-e2e';

async function lancerMongoTemporaire() {
  const { MongoMemoryServer } = await import('mongodb-memory-server-core');
  const instance = await MongoMemoryServer.create();
  return { uri: instance.getUri(BASE_E2E), arreter: () => instance.stop() };
}

/** Base des tests : `uri` fournie, sinon mongod temporaire ; null (dépôt en mémoire) si impossible et non obligatoire. */
export async function preparerBase({ uri, obligatoire = false, lancerMongo = lancerMongoTemporaire, journal = console.warn } = {}) {
  if (uri) return { uri, nature: 'base fournie (MONGODB_URI_E2E)', arreter: async () => {} };
  try {
    const instance = await lancerMongo();
    return { ...instance, nature: 'mongod temporaire (mongodb-memory-server)' };
  } catch (err) {
    if (obligatoire) throw new Error(`MongoDB impossible à lancer pour les tests e2e et E2E_MONGO_OBLIGATOIRE=1 : ${err.message}`);
    journal(`AVERTISSEMENT : MongoDB impossible à lancer (${err.message}) : API e2e sur dépôt en mémoire (E2E_MONGO_OBLIGATOIRE=1 pour l'exiger).`);
    return null;
  }
}

/** Démarre l'API réelle sur `port` (0 = libre) ; renvoie `{ port, nature, arreter }`. */
export async function demarrerApiE2e({ port = PORT_API_E2E, hote = '127.0.0.1', ...options } = {}) {
  const base = await preparerBase(options);
  let depot = creerDepotMemoire();
  let etatBase = async () => false;
  if (base) {
    const db = await connecter(base.uri);
    depot = creerDepotMongo(db);
    await depot.initialiser();
    etatBase = baseJoignable;
  }
  const app = creerApp({ etatBase, obtenirDepot: () => depot });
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
