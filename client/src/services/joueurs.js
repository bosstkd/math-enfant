// Profils d'enfants sur l'appareil (story #257). Aucun texte ici.
// - `maths-en-jouant.joueurs` : derniers profils du compte lus sur le serveur (écran des avatars hors connexion).
// - `maths-en-jouant.joueur` : profil actif (dernier avatar touché), gardé sur l'appareil.
// - `maths-en-jouant.entree` (sessionStorage) : entrée faite dans CET onglet. Relancer l'application (nouvel onglet,
//   application rouverte) repart de l'écran des avatars, jamais directement dans un profil ; recharger la page, non.
// Story #258 : le profil actif est celui dont les données de jeu (progression, album, réglages, son) sont lues et
// enregistrées dans l'espace enfant (`profilJoue`).
import { joueursValides, joueurValide } from '../logique/joueurs.js';
import { profilsRattaches } from './compteAppareil.js';
import { ecrire, effacer, lire } from './stockage.js';

export const CLE_JOUEURS = 'maths-en-jouant.joueurs';
export const CLE_JOUEUR = 'maths-en-jouant.joueur';
export const CLE_ENTREE = 'maths-en-jouant.entree';

const lu = (cle) => {
  try {
    return JSON.parse(lire(cle) ?? 'null');
  } catch {
    return null;
  }
};
// Abonnés prévenus quand le profil actif change (bouton son : choix propre à chaque enfant).
const abonnes = new Set();
export function abonnerJoueur(fonction) {
  abonnes.add(fonction);
  return () => abonnes.delete(fonction);
}
const prevenir = () => {
  for (const fonction of [...abonnes]) fonction();
};

/** Profils connus sur l'appareil, ou null. */
export const joueursMemorises = () => joueursValides(lu(CLE_JOUEURS));

export function memoriserJoueurs(liste) {
  ecrire(CLE_JOUEURS, JSON.stringify(liste));
}

/** Profil actif `{ id, surnom, avatarId }`, ou null. */
export function joueurActif() {
  const j = lu(CLE_JOUEUR);
  return joueurValide(j) ? j : null;
}

/** Identifiant du profil actif (données de jeu de l'espace enfant), ou null (données de l'appareil sans profil). */
export const profilJoue = () => joueurActif()?.id ?? null;

/**
 * Profils dont l'appareil peut garder des données en attente d'envoi : profil actif, profils connus, puis profils
 * rattachés à un compte (story #259 : leurs séries attendent même si la liste des avatars a été oubliée).
 */
export function profilsDeLAppareil() {
  const ids = [profilJoue(), ...(joueursMemorises() ?? []).map((j) => j.id), ...profilsRattaches()].filter(Boolean);
  return [...new Set(ids)];
}

export function choisirJoueur({ id, surnom, avatarId }) {
  ecrire(CLE_JOUEUR, JSON.stringify({ id, surnom, avatarId }));
  marquerEntree();
  prevenir();
}

export function oublierJoueurActif() {
  effacer(CLE_JOUEUR);
  prevenir();
}

/** Parent déconnecté : profils et profil actif oubliés, l'entrée sera refaite. */
export function oublierJoueurs() {
  effacer(CLE_JOUEURS);
  effacer(CLE_JOUEUR);
  prevenir();
  try {
    globalThis.sessionStorage?.removeItem(CLE_ENTREE);
  } catch {
    // stockage indisponible
  }
}

const entreesMemoire = new Set(); // repli si sessionStorage est indisponible

export function entreeFaite() {
  try {
    if (globalThis.sessionStorage) return globalThis.sessionStorage.getItem(CLE_ENTREE) === '1';
  } catch {
    // repli mémoire
  }
  return entreesMemoire.has(CLE_ENTREE);
}

export function marquerEntree() {
  entreesMemoire.add(CLE_ENTREE);
  try {
    globalThis.sessionStorage?.setItem(CLE_ENTREE, '1');
  } catch {
    // repli mémoire
  }
}

/** Tests : oublie le repli mémoire. */
export function reinitialiserEntree() {
  entreesMemoire.clear();
}
