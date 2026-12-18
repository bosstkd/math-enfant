// Profils d'enfants du compte parent (story #256).
// Collection `profils` : { _id = identifiant du profil (UUID v4, même format que les profils de progression),
// compteId (compte parent propriétaire), place (0 à 5), surnom (1 à 20 caractères), avatarId (IDS_AVATARS), creeLe }.
// Index unique { compteId, place } : au plus PROFILS_MAX profils par compte, même en cas de créations simultanées.
// Aucune autre information sur l'enfant n'est enregistrée (champs reçus en plus ignorés).
// Suppression = effacement en cascade de toutes les données rattachées au profil : progression (niveaux, séries,
// totaux, notions), album, réglages (opérations choisies, sons), puis le profil lui-même (dernier : une suppression
// interrompue peut être relancée).
import { randomUUID } from 'node:crypto';
import { PROFILS_MAX } from '../../partage/enfants.js';
import { COLLECTION_ALBUMS } from './album.js';
import { COLLECTION_REGLAGES } from './reglages.js';

export const COLLECTION_PROFILS = 'profils';
export const COLLECTION_PROGRESSIONS = 'progressions';
// Collections effacées pour un profil supprimé (champ `profilId`).
export const COLLECTIONS_DU_PROFIL = Object.freeze([COLLECTION_PROGRESSIONS, COLLECTION_ALBUMS, COLLECTION_REGLAGES]);

const DOUBLON = 11000;
const PLACES = Array.from({ length: PROFILS_MAX }, (_, i) => i);

const versProfil = (d) => ({ id: String(d._id), surnom: d.surnom, avatarId: d.avatarId });

/** Partie « profils d'enfants » du dépôt MongoDB. */
export function depotProfilsMongo(db) {
  const profils = db.collection(COLLECTION_PROFILS);
  return {
    async initialiserProfils() {
      await profils.createIndex({ compteId: 1, place: 1 }, { unique: true });
    },
    /** Profils du compte, du plus ancien au plus récent. */
    async listerProfils(compteId) {
      const documents = await profils.find({ compteId }).sort({ creeLe: 1, _id: 1 }).toArray();
      return documents.map(versProfil);
    },
    /** `{ id, compteId, surnom, avatarId }` ou null. */
    async lireProfil(profilId) {
      const d = await profils.findOne({ _id: profilId });
      return d ? { ...versProfil(d), compteId: d.compteId } : null;
    },
    // Crée le profil ; null si le compte en a déjà PROFILS_MAX. Chaque profil occupe une place 0..PROFILS_MAX-1,
    // index unique { compteId, place } : même avec des créations simultanées, jamais plus de PROFILS_MAX.
    async creerProfil(compteId, surnom, avatarId) {
      for (let essai = 0; essai < PROFILS_MAX * 2; essai++) {
        const prises = new Set((await profils.find({ compteId }, { projection: { place: 1 } }).toArray()).map((d) => d.place));
        const place = PLACES.find((p) => !prises.has(p));
        if (place === undefined) return null;
        const document = { _id: randomUUID(), compteId, place, surnom, avatarId, creeLe: new Date() };
        try {
          await profils.insertOne(document);
          return versProfil(document);
        } catch (err) {
          // place prise au même instant par une autre création : on en cherche une autre
          if (err?.code !== DOUBLON) throw err;
        }
      }
      return null;
    },
    /** Identifiants de tous les profils d'enfants de l'installation (migration, story #258). */
    async idsProfils() {
      return (await profils.find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id));
    },
    /** Modifie surnom et/ou avatar d'un profil du compte ; null s'il n'existe pas (ou plus) pour ce compte. */
    async modifierProfil(profilId, compteId, champs) {
      const d = await profils.findOneAndUpdate({ _id: profilId, compteId }, { $set: champs }, { returnDocument: 'after' });
      return d ? versProfil(d) : null;
    },
    /** Efface le profil du compte et toutes ses données ; false s'il n'existe pas pour ce compte. */
    async supprimerProfil(profilId, compteId) {
      if (!(await profils.findOne({ _id: profilId, compteId }))) return false;
      for (const nom of COLLECTIONS_DU_PROFIL) await db.collection(nom).deleteMany({ profilId });
      return (await profils.deleteOne({ _id: profilId, compteId })).deletedCount === 1;
    },
  };
}

/** Même dépôt en mémoire ; `effacerDonnees(profilId)` efface les données du profil dans le dépôt mémoire (cascade). */
export function depotProfilsMemoire({ effacerDonnees }) {
  const profils = new Map(); // id → { id, compteId, surnom, avatarId }
  return {
    async initialiserProfils() {},
    async listerProfils(compteId) {
      return [...profils.values()].filter((p) => p.compteId === compteId).map(({ id, surnom, avatarId }) => ({ id, surnom, avatarId }));
    },
    async lireProfil(profilId) {
      return profils.has(profilId) ? { ...profils.get(profilId) } : null;
    },
    async creerProfil(compteId, surnom, avatarId) {
      if ([...profils.values()].filter((p) => p.compteId === compteId).length >= PROFILS_MAX) return null;
      const profil = { id: randomUUID(), compteId, surnom, avatarId };
      profils.set(profil.id, profil);
      return { id: profil.id, surnom, avatarId };
    },
    async idsProfils() {
      return [...profils.keys()];
    },
    async modifierProfil(profilId, compteId, champs) {
      const actuel = profils.get(profilId);
      if (!actuel || actuel.compteId !== compteId) return null;
      const profil = { ...actuel, ...champs };
      profils.set(profilId, profil);
      return { id: profil.id, surnom: profil.surnom, avatarId: profil.avatarId };
    },
    async supprimerProfil(profilId, compteId) {
      const actuel = profils.get(profilId);
      if (!actuel || actuel.compteId !== compteId) return false;
      effacerDonnees(profilId);
      profils.delete(profilId);
      return true;
    },
  };
}
