// Configuration de la connexion MongoDB (logique pure, testée ; lecture de fichier injectable).
import { readFileSync } from 'node:fs';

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
 * Mot de passe MongoDB : MONGO_INITDB_ROOT_PASSWORD, sinon contenu du fichier MONGO_INITDB_ROOT_PASSWORD_FILE
 * (Docker Compose : mot de passe généré au premier démarrage par l'image mongo/ dans le volume « secrets-mongo »).
 * Fichier absent ou illisible → vide.
 */
export function motDePasseMongo(env, lireFichier = (chemin) => readFileSync(chemin, 'utf8')) {
  if (env.MONGO_INITDB_ROOT_PASSWORD) return env.MONGO_INITDB_ROOT_PASSWORD;
  if (!env.MONGO_INITDB_ROOT_PASSWORD_FILE) return '';
  try {
    return String(lireFichier(env.MONGO_INITDB_ROOT_PASSWORD_FILE)).trim();
  } catch {
    return '';
  }
}

/**
 * Configuration lue depuis l'environnement.
 * Docker Compose : authentification active par défaut (mot de passe généré, jamais versionné, et
 * MONGO_AUTH_OBLIGATOIRE=1). Hors Compose (développement, tests) sans identifiants : base sans authentification.
 * MONGO_AUTH_OBLIGATOIRE=1 : `refus` vaut true si une base est configurée sans authentification, et l'API refuse
 * alors de démarrer.
 */
export function configurationMongo(env, lireFichier) {
  const motDePasse = motDePasseMongo(env, lireFichier);
  const uri = uriMongo(env.MONGODB_URI, env.MONGO_INITDB_ROOT_USERNAME, motDePasse);
  const partiel = Boolean(env.MONGO_INITDB_ROOT_USERNAME) !== Boolean(motDePasse);
  const authentification = avecAuthentification(uri);
  const refus = env.MONGO_AUTH_OBLIGATOIRE === '1' && Boolean(uri) && !authentification;
  return { uri, authentification, partiel, refus };
}
