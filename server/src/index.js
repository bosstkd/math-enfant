import { creerApp } from './app.js';
import { configurationMongo } from './configuration.js';
import { baseJoignable, connecter } from './db.js';
import { creerDepotMongo } from './progression.js';

const port = Number(process.env.PORT) || 3000;
const { uri: mongoUri, authentification, partiel, refus } = configurationMongo({
  MONGODB_URI: process.env.MONGODB_URI,
  MONGO_INITDB_ROOT_USERNAME: process.env.MONGO_INITDB_ROOT_USERNAME,
  MONGO_INITDB_ROOT_PASSWORD: process.env.MONGO_INITDB_ROOT_PASSWORD,
  MONGO_AUTH_OBLIGATOIRE: process.env.MONGO_AUTH_OBLIGATOIRE,
});
if (partiel) console.warn('MONGO_INITDB_ROOT_USERNAME et MONGO_INITDB_ROOT_PASSWORD doivent être renseignés ensemble : identifiants ignorés');
if (refus) {
  console.error(
    'MONGO_AUTH_OBLIGATOIRE=1 : MongoDB sans authentification refusé. Renseigner MONGO_INITDB_ROOT_USERNAME/PASSWORD ' +
      '(base existante : ./scripts/activer-auth-mongo.sh).',
  );
  process.exit(1);
}
if (mongoUri && !authentification) {
  console.warn('MongoDB sans authentification (réseau Compose isolé). Production : identifiants + MONGO_AUTH_OBLIGATOIRE=1.');
}

// Dépôt de progression, disponible une fois MongoDB connecté (sinon l'API répond 503).
let depot = null;

async function connecterAvecReessais(essais = 10) {
  for (let i = 1; i <= essais; i++) {
    try {
      const db = await connecter(mongoUri);
      const nouveau = creerDepotMongo(db);
      await nouveau.initialiser();
      depot = nouveau;
      console.log(`MongoDB connecté (authentification ${authentification ? 'active' : 'désactivée'})`);
      return;
    } catch (err) {
      console.warn(`MongoDB indisponible (essai ${i}/${essais}) : ${err.message}`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

if (mongoUri) connecterAvecReessais();
else console.warn('MONGODB_URI non défini : démarrage sans base de données');

creerApp({ etatBase: baseJoignable, obtenirDepot: () => depot }).listen(port, () => {
  console.log(`API à l'écoute sur le port ${port}`);
});
