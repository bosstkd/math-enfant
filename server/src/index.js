import { creerApp } from './app.js';
import { secretSession } from './compte.js';
import { instancesApi } from './limiteur.js';
import { configurationMongo } from './configuration.js';
import { controleCourrier, creerCourrier, urlApplication } from './courrier.js';
import { baseJoignable, connecter } from './db.js';
import { creerDepotMongo } from './progression.js';
import { connecterSansLimite } from './reconnexion.js';
import { controleVersionServeur } from './versionServeur.js';

const port = Number(process.env.PORT) || 3000;
// Secret de session du compte parent (story #255) : obligatoire, sinon l'API refuse de démarrer.
const session = secretSession({ SESSION_SECRET: process.env.SESSION_SECRET, SESSION_SECRET_FILE: process.env.SESSION_SECRET_FILE });
if (session.erreur) {
  console.error(session.erreur);
  process.exit(1);
}
if (session.avertissement) console.warn(session.avertissement);
const { uri: mongoUri, authentification, partiel, refus } = configurationMongo({
  MONGODB_URI: process.env.MONGODB_URI,
  MONGO_INITDB_ROOT_USERNAME: process.env.MONGO_INITDB_ROOT_USERNAME,
  MONGO_INITDB_ROOT_PASSWORD: process.env.MONGO_INITDB_ROOT_PASSWORD,
  MONGO_INITDB_ROOT_PASSWORD_FILE: process.env.MONGO_INITDB_ROOT_PASSWORD_FILE,
  MONGO_AUTH_OBLIGATOIRE: process.env.MONGO_AUTH_OBLIGATOIRE,
});
if (partiel) console.warn('MONGO_INITDB_ROOT_USERNAME et MONGO_INITDB_ROOT_PASSWORD doivent être renseignés ensemble : identifiants ignorés');
if (refus) {
  console.error(
    'MONGO_AUTH_OBLIGATOIRE=1 : MongoDB sans authentification refusé. Renseigner MONGO_INITDB_ROOT_USERNAME et ' +
      'MONGO_INITDB_ROOT_PASSWORD (ou MONGO_INITDB_ROOT_PASSWORD_FILE ; sous Docker Compose : volume secrets-mongo).',
  );
  process.exit(1);
}
if (mongoUri && !authentification) {
  console.warn('MongoDB sans authentification (développement). Docker Compose active l’authentification par défaut.');
}

// E-mails (lien « mot de passe oublié », story #282) : serveur SMTP de l'exploitant (SMTP_URL), sinon journal.
// Story #298 : refus au démarrage en production sans SMTP_URL (sinon les liens seraient écrits dans le journal).
const envCourrier = { SMTP_URL: process.env.SMTP_URL, EMAIL_EXPEDITEUR: process.env.EMAIL_EXPEDITEUR, MISE_EN_PRODUCTION: process.env.MISE_EN_PRODUCTION };
const controleEnvoi = controleCourrier(envCourrier);
if (controleEnvoi.niveau === 'refus') {
  console.error(controleEnvoi.message);
  process.exit(1);
}
if (controleEnvoi.niveau === 'avertissement') console.warn(controleEnvoi.message);
const courrier = creerCourrier(envCourrier);
if (courrier.mode === 'smtp') {
  // Constat du serveur d'envoi (connexion + identifiants), jamais bloquant : il peut revenir plus tard.
  courrier
    .verifier()
    .then(() => console.log('Serveur d’envoi SMTP joignable (identifiants acceptés).'))
    .catch((err) => console.warn('AVERTISSEMENT : serveur d’envoi SMTP injoignable ou refusé :', err?.message ?? err));
}

// Dépôt de progression, disponible une fois MongoDB connecté (sinon l'API répond 503).
let depot = null;

// Essais sans limite (attente croissante plafonnée) : l'API devient prête dès que la base répond.
async function connecterBase() {
  await connecterSansLimite({
    tenter: async () => {
      const db = await connecter(mongoUri);
      // Dette « MongoDB 4.4 en fin de vie » : refus en production, avertissement ailleurs.
      const { version } = await db.admin().command({ buildInfo: 1 });
      const controle = controleVersionServeur(version, { MISE_EN_PRODUCTION: process.env.MISE_EN_PRODUCTION });
      if (controle.niveau === 'refus') {
        console.error(controle.message);
        process.exit(1);
      }
      if (controle.niveau === 'avertissement') console.warn(controle.message);
      const nouveau = creerDepotMongo(db);
      await nouveau.initialiser();
      depot = nouveau;
      // Données d'avant les profils d'enfants (story #258) : rattachées une seule fois ; échec → nouvel essai à la
      // prochaine création de profil (app.js) ou au prochain démarrage, sans bloquer l'API.
      nouveau
        .migrerDonneesSansProfil()
        .then((r) => r.etat === 'faite' && console.log(`Données sans profil rattachées au profil ${r.profilId}`))
        .catch((err) => console.error('Migration des données sans profil impossible :', err?.message ?? err));
    },
  });
  console.log(`MongoDB connecté (authentification ${authentification ? 'active' : 'désactivée'})`);
}

if (mongoUri) connecterBase();
else console.warn('MONGODB_URI non défini : démarrage sans base de données');

// Plusieurs instances derrière un répartiteur : INSTANCES_API = leur nombre (limites de secours partagées entre elles).
creerApp({
  etatBase: baseJoignable,
  obtenirDepot: () => depot,
  instances: instancesApi(process.env.INSTANCES_API),
  secretSession: session.secret,
  courrier,
  urlApplication: urlApplication(process.env),
}).listen(port, () => {
  console.log(`API à l'écoute sur le port ${port}`);
});
