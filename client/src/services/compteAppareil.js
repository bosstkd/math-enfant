// Compte parent vu par l'appareil (story #259) : à quel compte appartient chaque file d'envois. Aucun texte ici.
// - `maths-en-jouant.compte` : identifiant du compte parent de la dernière session connue sur l'appareil (posé à la
//   connexion et à chaque lecture réussie de la session ; oublié à la déconnexion volontaire). Gardé quand la session
//   expire (401) : c'est le compte qu'on attend pour envoyer.
// - `maths-en-jouant.profils-comptes` : { profilId: compteId } = chaque profil dont l'appareil a pu garder des données,
//   avec son compte. Jamais oublié à la déconnexion : les séries en attente d'un profil y restent rattachées, même si
//   la liste des profils de l'écran des avatars est effacée ; retiré quand le profil est supprimé.
// - `maths-en-jouant.reconnexion` : « 1 » quand la session du compte connu a expiré (401) : le mode parent affiche
//   « Reconnexion nécessaire » ; effacé dès que le compte est de nouveau connecté.
// - `maths-en-jouant.comptes-vus` : { compteId: date (ms) } = dernière fois que chaque compte a été vu sur l'appareil
//   (session lue/ouverte, ou série/autocollant d'un de ses profils) ; sert à oublier un compte absent depuis
//   DELAI_COMPTE_ABSENT_MS (story #282, services/comptesAbsents.js).
// Règle d'envoi : une file n'est envoyée que si son compte est celui connecté (ou inconnu). Les séries d'un compte
// ne partent jamais sous un autre compte connecté sur le même appareil : elles attendent le retour du bon compte.
import { vusValides } from '../logique/comptesAbsents.js';
import { ecrire, effacer, lire } from './stockage.js';

export const CLE_COMPTE = 'maths-en-jouant.compte';
export const CLE_PROFILS_COMPTES = 'maths-en-jouant.profils-comptes';
export const CLE_RECONNEXION = 'maths-en-jouant.reconnexion';
export const CLE_COMPTES_VUS = 'maths-en-jouant.comptes-vus';
// « 1 » après « Se déconnecter » sur cet appareil (story #328) ; effacé au retour d'un compte. Distingue la
// déconnexion volontaire d'un appareil jamais relié à un compte (décision `APRES_DECONNEXION`, logique/joueurs.js).
export const CLE_DECONNEXION = 'maths-en-jouant.deconnexion';

const BASE_API = `${import.meta.env.BASE_URL}api`;
const idValide = (id) => typeof id === 'string' && id !== '';

/** Échec transitoire d'un envoi : l'envoi reste en file (réseau, 5xx, 401 session absente/expirée, 408, 429). */
export const echecTransitoire = (statut) => statut >= 500 || statut === 401 || statut === 408 || statut === 429;

/** Compte de la dernière session connue sur l'appareil, ou null. */
export function compteConnu() {
  const id = lire(CLE_COMPTE);
  return idValide(id) ? id : null;
}

/** Dernières dates où chaque compte a été vu sur l'appareil `{ compte: ms }`. */
export function comptesVus() {
  try {
    return vusValides(JSON.parse(lire(CLE_COMPTES_VUS) ?? '{}'));
  } catch {
    return {};
  }
}

/** Compte vu sur l'appareil maintenant (son délai d'absence repart de zéro). */
export function noterCompteVu(compteId, maintenant = Date.now()) {
  if (!idValide(compteId)) return;
  const vus = comptesVus();
  if (vus[compteId] === maintenant) return;
  ecrire(CLE_COMPTES_VUS, JSON.stringify({ ...vus, [compteId]: maintenant }));
}

/** Comptes oubliés (absents) : leur date n'est plus gardée. */
export function oublierComptesVus(ids) {
  const vus = comptesVus();
  if (!ids.some((id) => id in vus)) return;
  for (const id of ids) delete vus[id];
  ecrire(CLE_COMPTES_VUS, JSON.stringify(vus));
}

/** Session lue ou ouverte pour ce compte : il devient le compte connu, la reconnexion n'est plus nécessaire. */
export function retenirCompte(compteId) {
  if (!idValide(compteId)) return;
  ecrire(CLE_COMPTE, compteId);
  effacer(CLE_RECONNEXION);
  effacer(CLE_DECONNEXION);
  noterCompteVu(compteId);
}

/** Déconnexion volontaire : plus aucun compte connu (les files gardent leur compte et attendent son retour). */
export function oublierCompte() {
  effacer(CLE_COMPTE);
  effacer(CLE_RECONNEXION);
  ecrire(CLE_DECONNEXION, '1');
}

/** Le parent s'est déconnecté volontairement sur cet appareil et aucun compte n'y est revenu depuis. */
export const deconnexionVolontaire = () => lire(CLE_DECONNEXION) === '1' && compteConnu() === null;

/** Réponse 401 : si un compte était connu, sa session a expiré → reconnexion nécessaire. */
export function sessionPerdue() {
  if (compteConnu()) ecrire(CLE_RECONNEXION, '1');
}

export const reconnexionNecessaire = () => lire(CLE_RECONNEXION) === '1' && compteConnu() !== null;

function profilsComptes() {
  try {
    const brut = JSON.parse(lire(CLE_PROFILS_COMPTES) ?? '{}');
    if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return {};
    return Object.fromEntries(Object.entries(brut).filter(([p, c]) => idValide(p) && idValide(c)));
  } catch {
    return {};
  }
}

/** Compte auquel appartient un profil (null si l'appareil ne le sait pas). */
export const compteDuProfil = (profil) => (profil ? (profilsComptes()[profil] ?? null) : null);

/** Profils rattachés à un compte sur cet appareil (leurs files sont relancées par le renvoi automatique). */
export const profilsRattaches = () => Object.keys(profilsComptes());

/** Table `{ profil: compte }` des profils rattachés (copie). */
export const rattachements = () => ({ ...profilsComptes() });

/** Rattache des profils au compte (liste lue sur le serveur pour la session de ce compte). */
export function rattacherProfils(ids, compteId = compteConnu()) {
  if (!idValide(compteId)) return;
  const table = profilsComptes();
  let change = false;
  for (const id of ids) {
    if (idValide(id) && table[id] !== compteId) {
      table[id] = compteId;
      change = true;
    }
  }
  if (change) ecrire(CLE_PROFILS_COMPTES, JSON.stringify(table));
}

/** Profil supprimé : il n'est plus rattaché à aucun compte. */
export function detacherProfil(profil) {
  const table = profilsComptes();
  if (!(profil in table)) return;
  delete table[profil];
  ecrire(CLE_PROFILS_COMPTES, JSON.stringify(table));
}

/** Compte à inscrire sur un nouvel envoi du profil : celui du profil, sinon celui de la session connue (ou null). */
export function compteDeLEnvoi(profil) {
  const compte = compteDuProfil(profil) ?? compteConnu();
  if (compte && profil) rattacherProfils([profil], compte);
  if (compte) noterCompteVu(compte); // un de ses profils joue sur l'appareil : le compte n'est pas absent
  return compte;
}

/**
 * Faux si la file appartient à un autre compte que celui connu sur l'appareil, ou si aucun compte n'y est connu
 * (déconnexion volontaire, story #320 : aucune requête vouée au 401) : elle attend le retour du bon compte.
 * File sans compte (antérieure à la story #259) : envoyée.
 */
export function envoiPermis(compte) {
  return !compte || compte === compteConnu();
}

// Compte de la session ouverte dans le navigateur : identifiant, null (401 : aucune session), INDISPONIBLE (réseau,
// serveur) ou INCONNU (réponse sans identifiant de compte).
export const INDISPONIBLE = Symbol('indisponible');
export const INCONNU = Symbol('inconnu');
export async function compteDeLaSession() {
  let rep;
  try {
    rep = await fetch(`${BASE_API}/session`, { headers: { Accept: 'application/json' } });
  } catch {
    return INDISPONIBLE;
  }
  if (rep.status === 401) return null;
  if (!rep.ok) return INDISPONIBLE;
  try {
    const { compteId } = (await rep.json()) ?? {};
    return idValide(compteId) ? compteId : INCONNU;
  } catch {
    return INCONNU;
  }
}

/**
 * Suite à donner à la réponse d'un envoi de la file d'un profil appartenant à `compte` :
 * - `retirer` : reçu (2xx) ou refusé pour une autre raison (donnée invalide) → cet envoi seul quitte la file ;
 * - `garder` : échec transitoire, session expirée (401 → reconnexion nécessaire), ou refus 403/404 alors que la
 *   session ouverte est celle d'un autre compte (le profil n'est pas supprimé : on attend le bon compte) ;
 * - `abandonner` : 403/404 sous le bon compte = profil supprimé entre-temps → toute la file du profil est abandonnée,
 *   comme le prévoit la suppression d'un profil.
 */
export async function suiteEnvoi(statut, compte, profil) {
  if (statut === 401) {
    sessionPerdue();
    return 'garder';
  }
  if (echecTransitoire(statut)) return 'garder';
  if (statut !== 403 && statut !== 404) return 'retirer';
  if (compte) {
    const actuel = await compteDeLaSession();
    if (actuel === INDISPONIBLE) return 'garder';
    if (actuel === null) {
      sessionPerdue();
      return 'garder';
    }
    if (actuel !== INCONNU && actuel !== compte) {
      retenirCompte(actuel); // un autre compte est connecté : la file attend le sien
      return 'garder';
    }
  }
  detacherProfil(profil);
  return 'abandonner';
}
