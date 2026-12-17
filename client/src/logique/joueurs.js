// Entrée dans l'espace enfant (story #257) : règles pures, sans stockage ni réseau.
// - Parent déconnecté (401) → écran de connexion parent (`connexion`).
// - Parent connecté → écran des avatars (`choixJoueur`), même sans profil (mascotte + bouton vers le mode parent).
// - Serveur injoignable → profils déjà connus sur l'appareil (`choixJoueur`), sinon l'espace enfant s'ouvre tel quel
//   (`entreeLibre` : application installée, jeux hors connexion).
import { avatarValide } from '../../../partage/enfants.js';

/** Profil d'enfant affichable : `{ id, surnom, avatarId }` (avatar connu). */
export const joueurValide = (p) =>
  p !== null && typeof p === 'object' && typeof p.id === 'string' && p.id !== '' && typeof p.surnom === 'string' && avatarValide(p.avatarId);

/** Liste de profils affichables, ou null si elle est illisible. */
export function joueursValides(liste) {
  if (!Array.isArray(liste) || !liste.every(joueurValide)) return null;
  return liste.map(({ id, surnom, avatarId }) => ({ id, surnom, avatarId }));
}

/**
 * Décision d'entrée. `session` : 'connecte' | 'deconnecte' | 'indisponible' ; `liste` : profils lus sur le serveur
 * (null si la lecture a échoué) ; `refus` : la lecture des profils a reçu 401 ; `memorises` : profils connus sur
 * l'appareil (null si aucun). → `{ etat: 'connexion' | 'choixJoueur' | 'entreeLibre', profils }`.
 */
export function etatEntree({ session, liste = null, refus = false, memorises = null }) {
  if (session === 'deconnecte' || refus) return { etat: 'connexion', profils: [] };
  if (session === 'connecte' && liste) return { etat: 'choixJoueur', profils: liste };
  if (memorises) return { etat: 'choixJoueur', profils: memorises };
  return { etat: 'entreeLibre', profils: [] };
}

/** Profil actif encore présent dans la liste (sinon null : profil supprimé par le parent). */
export const joueurDansListe = (actif, liste) => (actif && liste.find((p) => p.id === actif.id)) ?? null;

/**
 * Profil suivi dans le mode parent (story #258) : celui choisi s'il est encore dans la liste, sinon le profil actif
 * de l'appareil, sinon le premier ; null si le compte n'a aucun profil (données de l'appareil sans profil).
 */
export function profilSuivi(profils, choisi = null, actif = null) {
  const liste = Array.isArray(profils) ? profils : [];
  const present = (id) => id && liste.some((p) => p.id === id);
  if (present(choisi)) return choisi;
  if (present(actif)) return actif;
  return liste[0]?.id ?? null;
}
