// Réglages du mode parent : opérations proposées à l'enfant (au moins une).
// Collection `reglages` : { profilId (unique), operationsActives: [ids], misAJourLe }.
import { OPERATIONS, operationValide } from './progression.js';

export const COLLECTION_REGLAGES = 'reglages';

// Liste non vide d'opérations connues, sans doublon.
export const operationsActivesValides = (liste) =>
  Array.isArray(liste) && liste.length > 0 && liste.every(operationValide) && new Set(liste).size === liste.length;

// Réglages renvoyés par l'API ; par défaut toutes les opérations sont actives (`le` null).
export function reglagesDepuis(document) {
  const actives = document?.operationsActives;
  if (!operationsActivesValides(actives)) return { operationsActives: [...OPERATIONS], le: null };
  const le = document.misAJourLe instanceof Date ? document.misAJourLe.toISOString() : (document.misAJourLe ?? null);
  // ordre canonique des opérations
  return { operationsActives: OPERATIONS.filter((op) => actives.includes(op)), le };
}
