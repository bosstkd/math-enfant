// Réglages du mode parent : opérations proposées à l'enfant (au moins une).
// Collection `reglages` : { profilId (unique), operationsActives: [ids], version, misAJourLe, empreinteCleParent }.
// - `version` : compteur incrémenté par le serveur à chaque enregistrement ; le client fusionne d'après lui
//   (jamais d'après des dates venant d'horloges différentes).
// - `empreinteCleParent` : SHA-256 de la clé parent (secret aléatoire du navigateur) ; la première clé reçue
//   protège le profil, les modifications suivantes doivent présenter la même clé. Jamais renvoyée par l'API.
import { createHash } from 'node:crypto';
import { OPERATIONS, operationValide } from './progression.js';

export const COLLECTION_REGLAGES = 'reglages';
export const ENTETE_CLE_PARENT = 'x-cle-parent';

const FORMAT_CLE = /^[0-9a-f]{64}$/;
export const cleParentValide = (cle) => typeof cle === 'string' && FORMAT_CLE.test(cle);
export const empreinteCle = (cle) => createHash('sha256').update(cle).digest('hex');

// Liste non vide d'opérations connues, sans doublon.
export const operationsActivesValides = (liste) =>
  Array.isArray(liste) && liste.length > 0 && liste.every(operationValide) && new Set(liste).size === liste.length;

const versionValide = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);

// Réglages renvoyés par l'API ; par défaut toutes les opérations sont actives (`le` null, version 0).
export function reglagesDepuis(document) {
  const actives = document?.operationsActives;
  if (!operationsActivesValides(actives)) return { operationsActives: [...OPERATIONS], version: 0, le: null };
  const le = document.misAJourLe instanceof Date ? document.misAJourLe.toISOString() : (document.misAJourLe ?? null);
  // ordre canonique des opérations
  return { operationsActives: OPERATIONS.filter((op) => actives.includes(op)), version: versionValide(document.version), le };
}
