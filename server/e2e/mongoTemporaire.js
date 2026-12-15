// mongod temporaire des tests (mongodb-memory-server-core) : version FIGÉE à 4.4.29, seule version MongoDB du dépôt
// (= FROM de mongo/Dockerfile, testé) — aucun binaire récent n'est jamais téléchargé, quel que soit MONGOMS_VERSION.
// Utilisé par e2e/apiE2e.js (tests navigateur) et test/mongo.integration.test.js.
// mongod 4.4 exige libssl1.1 (absente des distributions récentes : scripts/preparer-mongodb.sh l'extrait dans un
// cache utilisateur) ; sans elle, échec avec un message en français qui demande une base externe (conteneur mongo 4.4).
export const VERSION_MONGO = '4.4.29';

/** Vrai si mongod n'a pas pu démarrer faute de bibliothèque (libssl1.1 / libcrypto.so.1.1). */
export const echecBibliotheque = (err) => /library is missing|libssl|libcrypto|\.so\.1\.1|error while loading shared libraries/i.test(String(err?.message ?? err));

/** Message d'échec en français : fournir `variable` (MONGODB_URI_E2E ou MONGODB_URI_TEST) vers le conteneur mongo 4.4. */
export const messageBinaireImpossible = (variable, err) =>
  `MongoDB ${VERSION_MONGO} (mongodb-memory-server) ne peut pas démarrer sur cette machine : bibliothèque libssl1.1 absente ` +
  `(${String(err?.message ?? err).split('\n')[0]}). Fournissez ${variable} vers le conteneur mongo 4.4 ` +
  `(ex. ${variable}=mongodb://127.0.0.1:27017/maths-en-jouant-test avec « docker run -d -p 127.0.0.1:27017:27017 mongo:${VERSION_MONGO} »), ` +
  'ou préparez libssl1.1 : eval "$(./scripts/preparer-mongodb.sh)".';

/**
 * Lance un mongod temporaire en version 4.4.29. `variable` = variable d'URI externe à conseiller en cas d'échec.
 * Bibliothèque absente → Error au message français ; autre échec (téléchargement impossible…) → erreur d'origine.
 */
export async function lancerMongoTemporaire({ base, variable = 'MONGODB_URI_E2E', creer } = {}) {
  const creerInstance =
    creer ?? (async (options) => (await import('mongodb-memory-server-core')).MongoMemoryServer.create(options));
  let instance;
  try {
    instance = await creerInstance({ binary: { version: VERSION_MONGO } });
  } catch (err) {
    if (echecBibliotheque(err)) throw new Error(messageBinaireImpossible(variable, err), { cause: err });
    throw err;
  }
  return { uri: instance.getUri(base), arreter: () => instance.stop() };
}
