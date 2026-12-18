// Migration « données sans profil » (story #258) : avant les profils d'enfants, la progression, l'album et les
// réglages étaient rangés sous un profil anonyme de l'appareil (UUID créé par le navigateur). Ces données, dont le
// `profilId` n'est celui d'aucun profil d'enfant, sont rattachées au PREMIER profil créé par le PREMIER compte de
// l'installation.
// - Une seule fois : marqueur `{ _id: MIGRATION_DONNEES_SANS_PROFIL, profilId, faiteLe, bilan }` dans la collection
//   `migrations`. Relancée (démarrage de l'API, création d'un profil, `node src/migrer.js`) : sans effet.
// - Rien n'est effacé : chaque document garde ses champs, `profilId` devient celui du profil cible et l'ancien est
//   gardé dans `profilIdOrigine`. Le nombre de documents est identique avant et après (testé).
// - Conflit (le profil cible a déjà un document pour la même notion, ou plusieurs anciens profils en ont un) : le
//   document le plus récent (`misAJourLe`) est rattaché, les autres restent tels quels sous leur ancien identifiant
//   (comptés dans `bilan.gardes`), jamais fusionnés ni supprimés.
// Primitives fournies par les dépôts (progression.js : MongoDB et mémoire) : `lireMigration`, `noterMigration`,
// `documentsRattaches(collection)`, `rattacher(collection, cle, ancien, cible)`, `premierCompteId`, `listerProfils`,
// `idsProfils`.
import { COLLECTIONS_DU_PROFIL } from './enfants.js';

export const COLLECTION_MIGRATIONS = 'migrations';
export const MIGRATION_DONNEES_SANS_PROFIL = 'donnees-sans-profil';

/** Profil cible : premier profil (le plus ancien) du premier compte de l'installation, ou null. */
export async function profilCibleMigration(depot) {
  const compteId = await depot.premierCompteId();
  if (!compteId) return null;
  const [premier] = await depot.listerProfils(compteId);
  return premier?.id ?? null;
}

const recent = (d) => (d.misAJourLe instanceof Date ? d.misAJourLe.getTime() : -Infinity);

/**
 * Rattache les données sans profil d'enfant au profil cible. Renvoie
 * `{ etat: 'faite' | 'deja-faite' | 'en-attente', profilId, bilan? }` (`en-attente` : aucun profil cible encore).
 */
export async function migrerDonneesSansProfil(depot) {
  const marque = await depot.lireMigration(MIGRATION_DONNEES_SANS_PROFIL);
  if (marque) return { etat: 'deja-faite', profilId: marque.profilId, bilan: marque.bilan };
  const cible = await profilCibleMigration(depot);
  if (!cible) return { etat: 'en-attente', profilId: null };
  const profils = new Set(await depot.idsProfils());
  const bilan = {};
  for (const collection of COLLECTIONS_DU_PROFIL) {
    const sansProfil = (await depot.documentsRattaches(collection))
      .filter((d) => !profils.has(d.profilId))
      .sort((a, b) => recent(b) - recent(a));
    const compte = { deplaces: 0, gardes: 0 };
    for (const d of sansProfil) {
      compte[(await depot.rattacher(collection, d.cle, d.profilId, cible)) ? 'deplaces' : 'gardes'] += 1;
    }
    bilan[collection] = compte;
  }
  await depot.noterMigration(MIGRATION_DONNEES_SANS_PROFIL, { profilId: cible, faiteLe: new Date(), bilan });
  return { etat: 'faite', profilId: cible, bilan };
}

/** Primitives MongoDB de la migration (étalées dans creerDepotMongo). */
export function depotMigrationMongo(db) {
  const DOUBLON = 11000;
  const migrations = db.collection(COLLECTION_MIGRATIONS);
  return {
    async lireMigration(id) {
      return migrations.findOne({ _id: id });
    },
    // Marqueur écrit une seule fois (deux migrations simultanées : la seconde est refusée par l'index _id).
    async noterMigration(id, contenu) {
      try {
        await migrations.insertOne({ _id: id, ...contenu });
      } catch (err) {
        if (err?.code !== DOUBLON) throw err;
      }
    },
    async documentsRattaches(collection) {
      const projection = { _id: 1, profilId: 1, misAJourLe: 1 };
      const documents = await db.collection(collection).find({}, { projection }).toArray();
      return documents.map((d) => ({ cle: d._id, profilId: d.profilId, misAJourLe: d.misAJourLe }));
    },
    // Vrai si le document a été rattaché ; faux si le profil cible a déjà le sien (index unique) ou s'il a changé.
    async rattacher(collection, cle, ancien, cible) {
      try {
        const r = await db
          .collection(collection)
          .updateOne({ _id: cle, profilId: ancien }, { $set: { profilId: cible, profilIdOrigine: ancien ?? null } });
        return r.modifiedCount === 1;
      } catch (err) {
        if (err?.code !== DOUBLON) throw err;
        return false;
      }
    },
    /** Nombre de documents des collections de données de profil (bilan, tests « rien n'est effacé »). */
    async compterDocuments() {
      const comptes = {};
      for (const nom of COLLECTIONS_DU_PROFIL) comptes[nom] = await db.collection(nom).countDocuments({});
      return comptes;
    },
  };
}
