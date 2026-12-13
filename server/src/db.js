import { MongoClient } from 'mongodb';

let client;

const clientParDefaut = (uri) => new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });

// Connexion paresseuse à MongoDB ; l'API démarre même si la base est absente.
// Chaque tentative ferme d'abord le client précédent (aucune connexion orpheline entre deux essais),
// et un client dont la connexion échoue est fermé aussitôt. `creerClient` est injectable (tests).
export async function connecter(uri, { creerClient = clientParDefaut } = {}) {
  if (!uri) return null;
  await fermer();
  const nouveau = creerClient(uri);
  try {
    await nouveau.connect();
  } catch (err) {
    await nouveau.close().catch(() => {});
    throw err;
  }
  client = nouveau;
  return client.db();
}

// Ferme le client courant (s'il existe) ; sans effet sinon. Les erreurs de fermeture sont ignorées.
export async function fermer() {
  const ancien = client;
  client = undefined;
  if (ancien) await ancien.close().catch(() => {});
}

export async function baseJoignable() {
  if (!client) return false;
  try {
    await client.db().command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}
