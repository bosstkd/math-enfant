// Modèle de progression : un document par profil anonyme et par opération.
// Collection `progressions` : { profilId, operation, niveau (1–3), creeLe, misAJourLe },
// index unique { profilId, operation }. Le niveau ne descend jamais ($max).

export const OPERATIONS = ['addition', 'soustraction', 'multiplication', 'division'];
export const NIVEAU_MIN = 1;
export const NIVEAU_MAX = 3;
export const COLLECTION = 'progressions';

const FORMAT_PROFIL = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const profilValide = (id) => typeof id === 'string' && FORMAT_PROFIL.test(id);
export const operationValide = (op) => OPERATIONS.includes(op);
export const niveauValide = (n) => Number.isInteger(n) && n >= NIVEAU_MIN && n <= NIVEAU_MAX;

// Niveaux de toutes les opérations (niveau 1 si rien n'est enregistré).
export function niveauxParOperation(documents) {
  const niveaux = Object.fromEntries(OPERATIONS.map((op) => [op, NIVEAU_MIN]));
  for (const d of documents) if (operationValide(d.operation) && niveauValide(d.niveau)) niveaux[d.operation] = d.niveau;
  return niveaux;
}

// Dépôt MongoDB.
export function creerDepotMongo(db) {
  const collection = db.collection(COLLECTION);
  return {
    async initialiser() {
      await collection.createIndex({ profilId: 1, operation: 1 }, { unique: true });
    },
    async lire(profilId) {
      const documents = await collection.find({ profilId }, { projection: { _id: 0, operation: 1, niveau: 1 } }).toArray();
      return niveauxParOperation(documents);
    },
    // Enregistre le niveau atteint ; renvoie le niveau conservé (le plus haut connu).
    async enregistrer(profilId, operation, niveau) {
      const maintenant = new Date();
      const document = await collection.findOneAndUpdate(
        { profilId, operation },
        { $max: { niveau }, $set: { misAJourLe: maintenant }, $setOnInsert: { creeLe: maintenant } },
        { upsert: true, returnDocument: 'after' },
      );
      return document?.niveau ?? niveau;
    },
  };
}

// Dépôt en mémoire (tests, démarrage sans base).
export function creerDepotMemoire() {
  const donnees = new Map();
  return {
    async initialiser() {},
    async lire(profilId) {
      return niveauxParOperation(
        [...donnees.entries()].filter(([cle]) => cle.startsWith(`${profilId}/`)).map(([cle, niveau]) => ({ operation: cle.split('/')[1], niveau })),
      );
    },
    async enregistrer(profilId, operation, niveau) {
      const cle = `${profilId}/${operation}`;
      const garde = Math.max(donnees.get(cle) ?? NIVEAU_MIN, niveau);
      donnees.set(cle, garde);
      return garde;
    },
  };
}
