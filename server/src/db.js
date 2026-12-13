import { MongoClient } from 'mongodb';

let client;

// Connexion paresseuse à MongoDB ; l'API démarre même si la base est absente.
export async function connecter(uri) {
  if (!uri) return null;
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
  await client.connect();
  return client.db();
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
