// Entrée dans l'espace enfant (story #257) : règles pures, sans stockage ni réseau.
// - Session expirée d'un compte connu de l'appareil (401 + reconnexion) → écran de connexion parent (`connexion`).
// - Aucun compte sur l'appareil (401 sans compte connu, story #268) → l'espace enfant s'ouvre tel quel
//   (`entreeLibre` : données de l'appareil, jamais envoyées), en ligne comme hors connexion.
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
 * Décision produit (stories #320 et #328) : entrée dans l'espace enfant après une déconnexion VOLONTAIRE du parent.
 * - `jeuxSansProfil` (choix appliqué) : les jeux s'ouvrent sans profil, sur les données de l'appareil, jamais
 *   envoyées ; le parent peut ensuite les ajouter au profil d'un enfant (components/JeuxSansProfil.jsx).
 * - `modeParent` (variante prête et testée) : l'espace enfant renvoie à la connexion du parent, comme une session
 *   expirée.
 * Seul point à changer si le responsable produit refuse le choix : `APRES_DECONNEXION` (le message affiché au parent
 * suit : `MESSAGES_DECONNEXION` de components/CompteParent.jsx). Un appareil jamais relié à un compte n'est pas
 * concerné : il ouvre toujours les jeux sans profil (story #268).
 */
export const ENTREES_APRES_DECONNEXION = Object.freeze({ jeuxSansProfil: 'entreeLibre', modeParent: 'connexion' });
export const APRES_DECONNEXION = 'jeuxSansProfil';

/**
 * Décision d'entrée. `session` : 'connecte' | 'deconnecte' | 'indisponible' ; `reconnexion` : la session refusée
 * était celle du compte connu de l'appareil (expirée) ; `liste` : profils lus sur le serveur (null si la lecture a
 * échoué) ; `refus` : la lecture des profils a reçu 401 (session perdue entre les deux lectures) ; `memorises` :
 * profils connus sur l'appareil (null si aucun) ; `deconnexion` : le parent s'est déconnecté
 * volontairement sur cet appareil (`apresDeconnexion` : décision appliquée, ci-dessus). → `{ etat: 'connexion' | 'choixJoueur' | 'entreeLibre', profils }`.
 */
export function etatEntree({
  session,
  reconnexion = false,
  liste = null,
  refus = false,
  memorises = null,
  deconnexion = false,
  apresDeconnexion = APRES_DECONNEXION,
}) {
  if (refus || (session === 'deconnecte' && reconnexion)) return { etat: 'connexion', profils: [] };
  if (session === 'deconnecte' && deconnexion) return { etat: ENTREES_APRES_DECONNEXION[apresDeconnexion], profils: [] };
  if (session === 'deconnecte') return { etat: 'entreeLibre', profils: [] };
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

/**
 * Écran des avatars ouvert d'emblée au lancement (story #268), sans afficher d'abord l'écran demandé : l'appareil
 * connaît déjà des profils, ou un compte connecté (session non expirée). Hors connexion, l'écran des avatars se
 * lit sur l'appareil : la vérification reste invisible.
 */
export const avatarsDEmblee = ({ memorises = null, compte = null, reconnexion = false }) =>
  memorises !== null || (compte !== null && !reconnexion);
