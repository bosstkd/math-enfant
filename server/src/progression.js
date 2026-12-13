// Modèle de progression : un document par profil anonyme et par opération.
// Collection `progressions` : { profilId, operation, niveau (1–3), derniereSerie?, creeLe, misAJourLe },
// index unique { profilId, operation }. Le niveau ne descend jamais ($max).
// `derniereSerie` = { niveau (de la série), bonnes (0–5, réussis du 1er coup), le (Date) } : dernière série jouée.
// `totaux` = { bonnes, exercices } : cumul de toutes les séries ($inc), pour le taux de bonnes réponses (mode parent).
import { COLLECTION_REGLAGES, reglagesDepuis } from './reglages.js';

export const OPERATIONS = ['addition', 'soustraction', 'multiplication', 'division'];
export const NIVEAU_MIN = 1;
export const NIVEAU_MAX = 3;
export const COLLECTION = 'progressions';
export const TAILLE_SERIE = 5;
export const SEUIL_ACQUISE = 4; // ≥ 4 sur 5 à la dernière série : notion acquise

const FORMAT_PROFIL = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const profilValide = (id) => typeof id === 'string' && FORMAT_PROFIL.test(id);
export const operationValide = (op) => OPERATIONS.includes(op);
export const niveauValide = (n) => Number.isInteger(n) && n >= NIVEAU_MIN && n <= NIVEAU_MAX;
export const bonnesValide = (n) => Number.isInteger(n) && n >= 0 && n <= TAILLE_SERIE;
// Bilan d'une série envoyé par le client : { niveau, bonnes }.
export const serieValide = (s) =>
  s !== null && typeof s === 'object' && !Array.isArray(s) && niveauValide(s.niveau) && bonnesValide(s.bonnes);

// État d'une notion (opération) d'après sa dernière série : acquise (≥ 4/5), a-revoir, a-decouvrir (jamais jouée).
export function etatNotion(serie) {
  if (!serie) return 'a-decouvrir';
  return serie.bonnes >= SEUIL_ACQUISE ? 'acquise' : 'a-revoir';
}

// Niveaux de toutes les opérations (niveau 1 si rien n'est enregistré).
export function niveauxParOperation(documents) {
  const niveaux = Object.fromEntries(OPERATIONS.map((op) => [op, NIVEAU_MIN]));
  for (const d of documents) if (operationValide(d.operation) && niveauValide(d.niveau)) niveaux[d.operation] = d.niveau;
  return niveaux;
}

const totalValide = (n) => Number.isInteger(n) && n >= 0;

// Progression complète : niveaux, dernière série, état de chaque notion et cumul des réponses.
export function progressionParOperation(documents) {
  const niveaux = niveauxParOperation(documents);
  const series = Object.fromEntries(OPERATIONS.map((op) => [op, null]));
  const totaux = Object.fromEntries(OPERATIONS.map((op) => [op, { bonnes: 0, exercices: 0 }]));
  for (const d of documents) {
    const t = d.totaux;
    if (operationValide(d.operation) && t && totalValide(t.bonnes) && totalValide(t.exercices) && t.bonnes <= t.exercices) {
      totaux[d.operation] = { bonnes: t.bonnes, exercices: t.exercices };
    }
    const s = d.derniereSerie;
    if (operationValide(d.operation) && serieValide(s)) {
      const le = s.le instanceof Date ? s.le.toISOString() : typeof s.le === 'string' ? s.le : null;
      series[d.operation] = { niveau: s.niveau, bonnes: s.bonnes, le };
    }
  }
  const notions = Object.fromEntries(OPERATIONS.map((op) => [op, etatNotion(series[op])]));
  return { niveaux, series, notions, totaux };
}

// Dépôt MongoDB.
export function creerDepotMongo(db) {
  const collection = db.collection(COLLECTION);
  const reglages = db.collection(COLLECTION_REGLAGES);
  return {
    async initialiser() {
      await collection.createIndex({ profilId: 1, operation: 1 }, { unique: true });
      await reglages.createIndex({ profilId: 1 }, { unique: true });
    },
    async lireReglages(profilId) {
      return reglagesDepuis(await reglages.findOne({ profilId }, { projection: { _id: 0 } }));
    },
    async enregistrerReglages(profilId, operationsActives) {
      const document = await reglages.findOneAndUpdate(
        { profilId },
        { $set: { operationsActives, misAJourLe: new Date() } },
        { upsert: true, returnDocument: 'after' },
      );
      return reglagesDepuis(document);
    },
    async lire(profilId) {
      const documents = await collection
        .find({ profilId }, { projection: { _id: 0, operation: 1, niveau: 1, derniereSerie: 1, totaux: 1 } })
        .toArray();
      return progressionParOperation(documents);
    },
    // Enregistre le niveau atteint (et la dernière série si fournie) ; renvoie le niveau conservé (le plus haut connu).
    async enregistrer(profilId, operation, niveau, serie) {
      const maintenant = new Date();
      const $set = { misAJourLe: maintenant };
      const maj = { $max: { niveau }, $set, $setOnInsert: { creeLe: maintenant } };
      if (serie) {
        $set.derniereSerie = { niveau: serie.niveau, bonnes: serie.bonnes, le: maintenant };
        maj.$inc = { 'totaux.bonnes': serie.bonnes, 'totaux.exercices': TAILLE_SERIE };
      }
      const document = await collection.findOneAndUpdate(
        { profilId, operation },
        maj,
        { upsert: true, returnDocument: 'after' },
      );
      return document?.niveau ?? niveau;
    },
  };
}

// Dépôt en mémoire (tests, démarrage sans base).
export function creerDepotMemoire() {
  const donnees = new Map(); // `${profilId}/${operation}` → { operation, niveau, derniereSerie?, totaux? }
  const reglages = new Map(); // profilId → { operationsActives, misAJourLe }
  return {
    async initialiser() {},
    async lireReglages(profilId) {
      return reglagesDepuis(reglages.get(profilId));
    },
    async enregistrerReglages(profilId, operationsActives) {
      reglages.set(profilId, { operationsActives: [...operationsActives], misAJourLe: new Date() });
      return reglagesDepuis(reglages.get(profilId));
    },
    async lire(profilId) {
      return progressionParOperation([...donnees.entries()].filter(([cle]) => cle.startsWith(`${profilId}/`)).map(([, d]) => d));
    },
    async enregistrer(profilId, operation, niveau, serie) {
      const cle = `${profilId}/${operation}`;
      const actuel = donnees.get(cle) ?? { operation, niveau: NIVEAU_MIN };
      const garde = { ...actuel, niveau: Math.max(actuel.niveau, niveau) };
      if (serie) {
        garde.derniereSerie = { niveau: serie.niveau, bonnes: serie.bonnes, le: new Date() };
        const t = actuel.totaux ?? { bonnes: 0, exercices: 0 };
        garde.totaux = { bonnes: t.bonnes + serie.bonnes, exercices: t.exercices + TAILLE_SERIE };
      }
      donnees.set(cle, garde);
      return garde.niveau;
    },
  };
}
