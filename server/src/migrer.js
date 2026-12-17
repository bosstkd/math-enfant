// Script de migration rejouable (story #258) : rattache les données sans profil d'enfant (progression, album,
// réglages d'avant les comptes) au premier profil du premier compte (migration.js). Une seule fois : relancé, il
// n'a aucun effet (marqueur dans la collection `migrations`). L'API la tente aussi d'elle-même (démarrage, création
// d'un profil) ; ce script sert à la lancer ou la vérifier à la main :
//   docker compose exec api node src/migrer.js
// Mêmes variables que l'API (MONGODB_URI, identifiants MongoDB). Codes : 0 faite ou déjà faite, 2 en attente
// (aucun profil d'enfant encore), 1 erreur.
import { configurationMongo } from './configuration.js';
import { connecter, fermer } from './db.js';
import { creerDepotMongo } from './progression.js';

const { uri, refus } = configurationMongo({
  MONGODB_URI: process.env.MONGODB_URI,
  MONGO_INITDB_ROOT_USERNAME: process.env.MONGO_INITDB_ROOT_USERNAME,
  MONGO_INITDB_ROOT_PASSWORD: process.env.MONGO_INITDB_ROOT_PASSWORD,
  MONGO_INITDB_ROOT_PASSWORD_FILE: process.env.MONGO_INITDB_ROOT_PASSWORD_FILE,
  MONGO_AUTH_OBLIGATOIRE: process.env.MONGO_AUTH_OBLIGATOIRE,
});
if (!uri || refus) {
  console.error('MONGODB_URI (et identifiants MongoDB) requis pour la migration.');
  process.exit(1);
}

try {
  const depot = creerDepotMongo(await connecter(uri));
  await depot.initialiser();
  const avant = await depot.compterDocuments();
  const resultat = await depot.migrerDonneesSansProfil();
  const apres = await depot.compterDocuments();
  console.log(JSON.stringify({ ...resultat, documentsAvant: avant, documentsApres: apres }));
  await fermer();
  process.exit(resultat.etat === 'en-attente' ? 2 : 0);
} catch (err) {
  console.error('Migration impossible :', err?.message ?? err);
  await fermer().catch(() => {});
  process.exit(1);
}
