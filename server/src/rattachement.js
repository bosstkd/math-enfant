// Rattachement manuel des anciens progrès d'un appareil (story #298, dette « Anciens profils en conflit non rattachés »).
// Avant les comptes, chaque navigateur rangeait ses données sous un profil anonyme (UUID) protégé par une clé secrète
// de 64 caractères hexadécimaux (`maths-en-jouant.cle-parent`, toujours présente sur ces appareils). La migration
// automatique (migration.js) ne rattache que le plus récent des anciens profils en conflit : les autres restent sous
// leur ancien identifiant. Depuis l'espace parent de l'ancien appareil, le parent connecté les rattache au profil
// d'enfant de son choix (`POST /api/profils/:profilId/rattachement` `{ ancienProfil, cle }`).
// - Preuve de propriété : la clé de l'appareil. L'identifiant est dérivé de la clé (`profilDepuisCleAncienne` :
//   SHA-256 de « maths-en-jouant/profil: » + clé, mis au format UUID v4, comme l'ancien client) ou la clé a été
//   enregistrée par l'ancien serveur (`empreinteCleParent` = SHA-256 de la clé, dans un document `reglages` de
//   l'ancien profil, même déplacé par la migration : `profilIdOrigine`). Connaître l'UUID seul ne suffit jamais.
// - Fusion, jamais d'écrasement : par notion, niveau le plus haut, totaux additionnés, dernière série la plus récente
//   (date de jeu `le`) ; album : exemplaires additionnés ; réglages : ceux du profil cible gardés (ceux de l'ancien
//   profil adoptés seulement si le profil cible n'en a pas).
// - Chaque document ancien est retiré atomiquement (findOneAndDelete) avant d'être fusionné : deux demandes
//   simultanées ne le comptent jamais deux fois. Les réglages (porteurs de la preuve) sont traités en dernier.
// - Un ancien profil qui est aujourd'hui un profil d'enfant (d'un compte quelconque) n'est jamais touché.
import { createHash } from 'node:crypto';
import { NIVEAU_MIN } from '../../partage/niveaux.js';
import { COLLECTION_ALBUMS } from './album.js';
import { COLLECTION_PROGRESSIONS } from './enfants.js';
import { COLLECTION_REGLAGES } from './reglages.js';

export const PREFIXE_PROFIL_ANCIEN = 'maths-en-jouant/profil:';
const FORMAT_CLE = /^[0-9a-f]{64}$/;
const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DOUBLON = 11000;

export const cleAncienneValide = (cle) => typeof cle === 'string' && FORMAT_CLE.test(cle);
export const ancienProfilValide = (id) => typeof id === 'string' && FORMAT_UUID.test(id);
export const empreinteCleAncienne = (cle) => createHash('sha256').update(cle).digest('hex');

/** Identifiant (format UUID v4) que l'ancien client dérivait de sa clé. */
export function profilDepuisCleAncienne(cle) {
  const x = createHash('sha256').update(PREFIXE_PROFIL_ANCIEN + cle).digest('hex');
  const variante = ((parseInt(x[16], 16) & 0x3) | 0x8).toString(16);
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-${variante}${x.slice(17, 20)}-${x.slice(20, 32)}`;
}

const dateDe = (v) => {
  const t = v instanceof Date ? v.getTime() : Date.parse(v ?? '');
  return Number.isFinite(t) ? t : -Infinity;
};
const entier = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);

/** Fusion pure d'une notion : `{ niveau, totaux, derniereSerie? }` (cible absente = valeurs de départ). */
export function fusionProgression(cible, ancien) {
  const niveau = Math.max(cible?.niveau ?? NIVEAU_MIN, ancien?.niveau ?? NIVEAU_MIN);
  const totaux = {
    bonnes: entier(cible?.totaux?.bonnes) + entier(ancien?.totaux?.bonnes),
    exercices: entier(cible?.totaux?.exercices) + entier(ancien?.totaux?.exercices),
  };
  const series = [cible?.derniereSerie, ancien?.derniereSerie].filter(Boolean);
  const derniereSerie = series.sort((a, b) => dateDe(b.le) - dateDe(a.le))[0];
  return derniereSerie ? { niveau, totaux, derniereSerie } : { niveau, totaux };
}

/** Fusion pure de deux albums `{ id: n }`. */
export function fusionAlbum(cible = {}, ancien = {}) {
  const album = { ...cible };
  for (const [id, n] of Object.entries(ancien ?? {})) album[id] = entier(album[id]) + entier(n);
  return album;
}

/**
 * Rattache l'ancien profil `ancien` (preuve : `cle`) au profil d'enfant `cible`. Renvoie
 * `{ etat: 'fait', bilan }` | `{ etat: 'aucune-donnee' }` | `{ etat: 'preuve-refusee' }` | `{ etat: 'profil-actuel' }`
 * | `{ etat: 'invalide' }`. `bilan` = documents rattachés par collection.
 */
export async function rattacherAncienProfil(depot, { cible, ancien, cle }) {
  if (!ancienProfilValide(ancien) || !cleAncienneValide(cle)) return { etat: 'invalide' };
  if (ancien === cible || (await depot.idsProfils()).includes(ancien)) return { etat: 'profil-actuel' };
  const preuve =
    profilDepuisCleAncienne(cle) === ancien || (await depot.empreintesAncienProfil(ancien)).includes(empreinteCleAncienne(cle));
  if (!preuve) return { etat: 'preuve-refusee' };
  return fusionnerAncienProfil(depot, cible, ancien);
}

// Chaque document ancien est retiré atomiquement puis fusionné dans le profil cible (réglages en dernier).
async function fusionnerAncienProfil(depot, cible, ancien) {
  const bilan = { [COLLECTION_PROGRESSIONS]: 0, [COLLECTION_ALBUMS]: 0, [COLLECTION_REGLAGES]: 0 };
  for (const collection of [COLLECTION_PROGRESSIONS, COLLECTION_ALBUMS, COLLECTION_REGLAGES]) {
    for (const cleDocument of await depot.clesDocumentsProfil(collection, ancien)) {
      const document = await depot.retirerDocument(collection, cleDocument, ancien);
      if (!document) continue; // déjà pris par une demande simultanée
      if (collection === COLLECTION_PROGRESSIONS) await depot.fusionnerProgression(cible, document);
      else if (collection === COLLECTION_ALBUMS) await depot.fusionnerAlbum(cible, document.autocollants ?? {});
      else await depot.adopterReglages(cible, document);
      bilan[collection] += 1;
    }
  }
  const total = Object.values(bilan).reduce((a, b) => a + b, 0);
  return total ? { etat: 'fait', bilan } : { etat: 'aucune-donnee' };
}

// Story #322 (dette « Anciens appareils sans clé non rattachables ») : un appareil qui n'a jamais reçu de clé, ou
// dont le stockage a été vidé, ne peut rien prouver par l'API. L'exploitant, qui a accès à la base, rattache alors
// lui-même un ancien profil après avoir reconnu la famille hors de l'application (code affiché dans l'espace parent
// de l'appareil, ou dates et niveaux de `listerAnciensProfils`). Jamais appelé par une route (testé) : seulement par
// `node src/anciensProgres.js rattacher <ancienProfil> <profilCible>`.

/**
 * Rattachement décidé par l'exploitant, sans clé. Renvoie `{ etat: 'fait', bilan }` | `{ etat: 'aucune-donnee' }` |
 * `{ etat: 'profil-actuel' }` (l'ancien profil est un profil d'enfant actuel) | `{ etat: 'profil-inconnu' }` (la
 * cible n'est pas un profil d'enfant) | `{ etat: 'invalide' }`.
 */
export async function rattacherParExploitant(depot, { cible, ancien }) {
  if (!ancienProfilValide(ancien) || !ancienProfilValide(cible)) return { etat: 'invalide' };
  const profils = await depot.idsProfils();
  if (ancien === cible || profils.includes(ancien)) return { etat: 'profil-actuel' };
  if (!profils.includes(cible)) return { etat: 'profil-inconnu' };
  return fusionnerAncienProfil(depot, cible, ancien);
}

const iso = (t) => (Number.isFinite(t) ? new Date(t).toISOString() : null);

/**
 * Résumé pur des anciens profils (documents dont le `profilId` n'est celui d'aucun profil d'enfant), le plus
 * récemment joué d'abord. `documents` : `{ [collection]: [{ profilId, operation?, niveau?, totaux?, derniereSerie?,
 * autocollants?, misAJourLe? }] }`. Chaque entrée : `{ ancienProfil, niveaux: { notion: n }, calculs, autocollants,
 * reglages, dernierJeu }` (aucune donnée personnelle : il n'y en a pas).
 */
export function resumerAnciensProfils(documents, idsProfils) {
  const actuels = new Set(idsProfils);
  const resumes = new Map();
  const resume = (id) => {
    if (!resumes.has(id)) resumes.set(id, { ancienProfil: id, niveaux: {}, calculs: 0, autocollants: 0, reglages: false, dernier: -Infinity });
    return resumes.get(id);
  };
  const noter = (r, ...dates) => {
    for (const d of dates) r.dernier = Math.max(r.dernier, dateDe(d));
  };
  for (const d of documents[COLLECTION_PROGRESSIONS] ?? []) {
    if (!ancienProfilValide(d.profilId) || actuels.has(d.profilId)) continue;
    const r = resume(d.profilId);
    r.niveaux[d.operation] = d.niveau ?? NIVEAU_MIN;
    r.calculs += entier(d.totaux?.exercices);
    noter(r, d.misAJourLe, d.derniereSerie?.le);
  }
  for (const d of documents[COLLECTION_ALBUMS] ?? []) {
    if (!ancienProfilValide(d.profilId) || actuels.has(d.profilId)) continue;
    const r = resume(d.profilId);
    r.autocollants += Object.values(d.autocollants ?? {}).reduce((a, n) => a + entier(n), 0);
    noter(r, d.misAJourLe);
  }
  for (const d of documents[COLLECTION_REGLAGES] ?? []) {
    if (!ancienProfilValide(d.profilId) || actuels.has(d.profilId)) continue;
    const r = resume(d.profilId);
    r.reglages = true;
    noter(r, d.misAJourLe);
  }
  return [...resumes.values()]
    .sort((a, b) => b.dernier - a.dernier || a.ancienProfil.localeCompare(b.ancienProfil))
    .map(({ dernier, ...r }) => ({ ...r, dernierJeu: iso(dernier) }));
}

/** Anciens profils encore sur le serveur (primitive `contenusDocuments(collection)`). */
export async function listerAnciensProfils(depot) {
  const documents = {};
  for (const collection of [COLLECTION_PROGRESSIONS, COLLECTION_ALBUMS, COLLECTION_REGLAGES]) {
    documents[collection] = await depot.contenusDocuments(collection);
  }
  return resumerAnciensProfils(documents, await depot.idsProfils());
}

/** Primitives MongoDB (étalées dans creerDepotMongo). */
export function depotRattachementMongo(db) {
  const progressions = db.collection(COLLECTION_PROGRESSIONS);
  const albums = db.collection(COLLECTION_ALBUMS);
  const reglages = db.collection(COLLECTION_REGLAGES);
  // Deux créations simultanées du même document cible : l'une est refusée par l'index unique, elle recommence.
  const avecReprise = async (f) => {
    try {
      return await f();
    } catch (err) {
      if (err?.code !== DOUBLON) throw err;
      return f();
    }
  };
  return {
    async contenusDocuments(collection) {
      const projection = { _id: 0, profilId: 1, operation: 1, niveau: 1, totaux: 1, 'derniereSerie.le': 1, autocollants: 1, misAJourLe: 1 };
      return db.collection(collection).find({}, { projection }).toArray();
    },
    async empreintesAncienProfil(ancien) {
      const documents = await reglages
        .find({ $or: [{ profilId: ancien }, { profilIdOrigine: ancien }], empreinteCleParent: { $exists: true } }, { projection: { _id: 0, empreinteCleParent: 1 } })
        .toArray();
      return documents.map((d) => d.empreinteCleParent);
    },
    async clesDocumentsProfil(collection, profilId) {
      return (await db.collection(collection).find({ profilId }, { projection: { _id: 1 } }).toArray()).map((d) => d._id);
    },
    async retirerDocument(collection, cle, profilId) {
      return db.collection(collection).findOneAndDelete({ _id: cle, profilId });
    },
    // Une seule mise à jour par pipeline : niveau max, totaux additionnés, dernière série la plus récente (`le`).
    async fusionnerProgression(cible, ancien) {
      const maintenant = new Date();
      const $set = {
        niveau: { $max: [{ $ifNull: ['$niveau', NIVEAU_MIN] }, ancien.niveau ?? NIVEAU_MIN] },
        'totaux.bonnes': { $add: [{ $ifNull: ['$totaux.bonnes', 0] }, entier(ancien.totaux?.bonnes)] },
        'totaux.exercices': { $add: [{ $ifNull: ['$totaux.exercices', 0] }, entier(ancien.totaux?.exercices)] },
        misAJourLe: { $literal: maintenant },
        creeLe: { $ifNull: ['$creeLe', { $literal: maintenant }] },
      };
      if (ancien.derniereSerie) {
        const serie = { $literal: ancien.derniereSerie };
        const dateAncienne = { $literal: ancien.derniereSerie.le ?? new Date(0) };
        $set.derniereSerie = { $cond: [{ $lte: [{ $ifNull: ['$derniereSerie.le', new Date(0)] }, dateAncienne] }, serie, '$derniereSerie'] };
      }
      await avecReprise(() =>
        progressions.updateOne({ profilId: cible, operation: ancien.operation }, [{ $set }], { upsert: true }),
      );
    },
    async fusionnerAlbum(cible, autocollants) {
      const maintenant = new Date();
      const $inc = {};
      for (const [id, n] of Object.entries(autocollants)) if (entier(n)) $inc[`autocollants.${id}`] = entier(n);
      const maj = { $set: { misAJourLe: maintenant }, $setOnInsert: { creeLe: maintenant } };
      if (Object.keys($inc).length) maj.$inc = $inc;
      await avecReprise(() => albums.updateOne({ profilId: cible }, maj, { upsert: true }));
    },
    async adopterReglages(cible, ancien) {
      const { operationsActives, sons } = ancien;
      const maintenant = new Date();
      await avecReprise(() =>
        reglages.updateOne(
          { profilId: cible },
          { $setOnInsert: { operationsActives, sons: sons !== false, version: 1, creeLe: maintenant, misAJourLe: maintenant } },
          { upsert: true },
        ),
      );
    },
  };
}

/**
 * Primitives en mémoire (dépôt des tests) sur les tables de creerDepotMemoire : progressions `${profilId}/${op}` →
 * document, albums et réglages profilId → document. `empreintes` : profilId → empreinte de l'ancienne clé (tests).
 */
export function depotRattachementMemoire({ progressions, albums, reglages, empreintes }) {
  const tables = { [COLLECTION_PROGRESSIONS]: progressions, [COLLECTION_ALBUMS]: albums, [COLLECTION_REGLAGES]: reglages };
  const profilDe = (collection, cle) => (collection === COLLECTION_PROGRESSIONS ? cle.slice(0, cle.indexOf('/')) : cle);
  return {
    async contenusDocuments(collection) {
      return [...tables[collection].entries()].map(([cle, d]) => ({ ...d, profilId: profilDe(collection, cle) }));
    },
    async empreintesAncienProfil(ancien) {
      const present = [...reglages].some(([cle, d]) => cle === ancien || d.profilIdOrigine === ancien);
      return present && empreintes.has(ancien) ? [empreintes.get(ancien)] : [];
    },
    async clesDocumentsProfil(collection, profilId) {
      return [...tables[collection].keys()].filter((cle) => profilDe(collection, cle) === profilId);
    },
    async retirerDocument(collection, cle, profilId) {
      const table = tables[collection];
      if (!table.has(cle) || profilDe(collection, cle) !== profilId) return null;
      const document = table.get(cle);
      table.delete(cle);
      return collection === COLLECTION_PROGRESSIONS ? document : { ...document, profilId };
    },
    async fusionnerProgression(cible, ancien) {
      const cle = `${cible}/${ancien.operation}`;
      const actuel = progressions.get(cle) ?? { operation: ancien.operation, niveau: NIVEAU_MIN };
      progressions.set(cle, { ...actuel, ...fusionProgression(actuel, ancien), misAJourLe: new Date() });
    },
    async fusionnerAlbum(cible, autocollants) {
      const actuel = albums.get(cible) ?? { autocollants: {}, idsAttributions: [] };
      albums.set(cible, { ...actuel, autocollants: fusionAlbum(actuel.autocollants, autocollants), misAJourLe: new Date() });
    },
    async adopterReglages(cible, ancien) {
      if (reglages.has(cible)) return;
      reglages.set(cible, { operationsActives: ancien.operationsActives, sons: ancien.sons !== false, version: 1, misAJourLe: new Date() });
    },
  };
}
