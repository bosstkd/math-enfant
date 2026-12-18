// Réglages du mode parent : opérations proposées à l'enfant (au moins une) et sons autorisés (story #232).
// Collection `reglages` : { profilId (unique, profil d'enfant du compte, story #258), operationsActives: [ids], sons: booléen,
// version, misAJourLe }.
// - `sons` : false = le parent coupe tous les sons de l'espace enfant ; absent = autorisés (défaut).
// - `version` : compteur incrémenté par le serveur à chaque enregistrement ; le client fusionne d'après lui
//   (jamais d'après des dates venant d'horloges différentes).
// - Accès : session du compte parent et profil appartenant à ce compte (app.js, story #258). D'anciens documents
//   peuvent garder un champ `empreinteCleParent` (clé de profil anonyme d'avant les comptes) : jamais renvoyé ;
//   lu seulement comme preuve par le rattachement des anciens progrès (rattachement.js, story #298).
import { OPERATIONS, operationValide } from './progression.js';

export const COLLECTION_REGLAGES = 'reglages';

// Liste non vide d'opérations connues, sans doublon.
export const operationsActivesValides = (liste) =>
  Array.isArray(liste) && liste.length > 0 && liste.every(operationValide) && new Set(liste).size === liste.length;

// Réglage « Sons » : booléen ; absent de la requête = inchangé (anciens clients).
export const sonsValide = (sons) => sons === undefined || typeof sons === 'boolean';
export const sonsDepuis = (document) => document?.sons !== false;

const versionValide = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);

// Réglages renvoyés par l'API ; par défaut toutes les opérations sont actives et les sons autorisés
// (`le` null, version 0).
export function reglagesDepuis(document) {
  const actives = document?.operationsActives;
  const sons = sonsDepuis(document);
  if (!operationsActivesValides(actives)) return { operationsActives: [...OPERATIONS], sons, version: 0, le: null };
  const le = document.misAJourLe instanceof Date ? document.misAJourLe.toISOString() : (document.misAJourLe ?? null);
  // ordre canonique des opérations
  return { operationsActives: OPERATIONS.filter((op) => actives.includes(op)), sons, version: versionValide(document.version), le };
}
