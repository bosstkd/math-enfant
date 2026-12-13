import { creerApp } from './app.js';
import { baseJoignable, connecter } from './db.js';
import { creerDepotMongo } from './progression.js';

const port = Number(process.env.PORT) || 3000;
const mongoUri = process.env.MONGODB_URI;

// Dépôt de progression, disponible une fois MongoDB connecté (sinon l'API répond 503).
let depot = null;

async function connecterAvecReessais(essais = 10) {
  for (let i = 1; i <= essais; i++) {
    try {
      const db = await connecter(mongoUri);
      const nouveau = creerDepotMongo(db);
      await nouveau.initialiser();
      depot = nouveau;
      console.log('MongoDB connecté');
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
