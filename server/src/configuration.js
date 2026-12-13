// Configuration de la connexion MongoDB (logique pure, testée).

const PREFIXE = /^(mongodb(?:\+srv)?:\/\/)([^@/]*@)?(.*)$/;

/**
 * Chaîne de connexion effective : si les identifiants MONGO_INITDB_ROOT_USERNAME/PASSWORD
 * sont fournis et que l'URI n'en contient pas déjà, ils y sont insérés (encodés),
 * avec authSource=admin (compte créé dans la base admin). Sinon l'URI est renvoyée telle quelle.
 */
export function uriMongo(uri, utilisateur, motDePasse) {
  if (!uri) return uri;
  if (!utilisateur || !motDePasse) return uri;
  const m = PREFIXE.exec(uri);
  if (!m || m[2]) return uri;
  const identifiants = `${encodeURIComponent(utilisateur)}:${encodeURIComponent(motDePasse)}@`;
  let reste = m[3];
  if (!/[?&]authSource=/.test(reste)) {
    if (!reste.includes('/')) reste += '/';
    reste += reste.includes('?') ? '&authSource=admin' : '?authSource=admin';
  }
  return m[1] + identifiants + reste;
}

/** Vrai si la chaîne de connexion porte des identifiants (authentification active). */
export const avecAuthentification = (uri) => Boolean(uri && PREFIXE.exec(uri)?.[2]);

/**
 * Configuration lue depuis l'environnement.
 * Sans identifiants, la base est utilisée sans authentification (choix par défaut : aucun mot de passe dans le
 * dépôt, base isolée dans le réseau Compose). MONGO_AUTH_OBLIGATOIRE=1 (production) : `refus` vaut true si une
 * base est configurée sans authentification, et l'API refuse alors de démarrer.
 */
export function configurationMongo(env) {
  const uri = uriMongo(env.MONGODB_URI, env.MONGO_INITDB_ROOT_USERNAME, env.MONGO_INITDB_ROOT_PASSWORD);
  const partiel = Boolean(env.MONGO_INITDB_ROOT_USERNAME) !== Boolean(env.MONGO_INITDB_ROOT_PASSWORD);
  const authentification = avecAuthentification(uri);
  const refus = env.MONGO_AUTH_OBLIGATOIRE === '1' && Boolean(uri) && !authentification;
  return { uri, authentification, partiel, refus };
}
