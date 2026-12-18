import { envoisAlbumEnAttente, envoyerAlbumEnAttente } from './album.js';
import { oublierComptesAbsents } from './comptesAbsents.js';
import { profilsDeLAppareil } from './joueurs.js';
import { envoisEnAttente, envoyerEnAttente } from './progression.js';
import { envoyerReglagesEnAttente, reglagesEnAttente } from './reglages.js';

// Renvoi automatique de ce qui n'a pas encore été reçu par le serveur (progression, réglages et album),
// sans attendre la fin de série suivante : au démarrage et à chaque changement d'écran (App),
// au retour du réseau (`online`) et quand l'application redevient visible.
// Renvoi périodique : si quelque chose reste en attente alors que le réseau est là et l'application visible
// (serveur en panne, 5xx), un nouvel essai est planifié, de plus en plus espacé (DELAIS_RENVOI_MS, puis le dernier).
// Seule minuterie de l'application : invisible pour l'enfant (aucun compte à rebours, aucun effet sur les exercices),
// annulée dès que tout est envoyé, hors ligne, application cachée, ou désabonnement.

export const DELAIS_RENVOI_MS = Object.freeze([15_000, 30_000, 60_000, 120_000, 300_000]);

// Délai avant le n-ième essai périodique (0 = premier) : doublé à chaque échec, plafonné à 5 minutes.
export const delaiRenvoi = (essai) => DELAIS_RENVOI_MS[Math.min(Math.max(essai, 0), DELAIS_RENVOI_MS.length - 1)];

// Par profil d'enfant connu sur l'appareil (story #258 : profil actif et profils mémorisés, chacun sa file) ; les
// données de l'appareil sans profil ne sont jamais envoyées (rattachées au premier profil à la connexion).
const enAttentePour = (profil) =>
  envoisEnAttente(profil).length > 0 || reglagesEnAttente(profil) || envoisAlbumEnAttente(profil).length > 0;
export const quelqueChoseEnAttente = () => profilsDeLAppareil().some(enAttentePour);

// Renvoi périodique actif (posé par demarrerRenvoiAutomatique) : { planifier, annuler, peutPlanifier, minuteur, essai }.
let periodique = null;

function replanifier() {
  if (!periodique) return;
  if (periodique.minuteur !== null) periodique.annuler(periodique.minuteur);
  periodique.minuteur = null;
  if (!quelqueChoseEnAttente()) {
    periodique.essai = 0;
    return;
  }
  // Hors ligne ou application cachée : les événements `online` / `visibilitychange` relanceront.
  if (!periodique.peutPlanifier()) return;
  const actuel = periodique;
  const delai = delaiRenvoi(actuel.essai);
  actuel.essai += 1;
  actuel.minuteur = actuel.planifier(() => {
    actuel.minuteur = null;
    return relancerEnvois();
  }, delai);
}

// Relance les envois en attente (rien à faire → aucun appel réseau). Ne rejette jamais.
// Ce qui reste en attente ensuite est réessayé plus tard (renvoi périodique, s'il est démarré).
export async function relancerEnvois() {
  // Story #282 : files d'un compte absent depuis 90 jours oubliées avant la relance (jamais gardées sans limite).
  try {
    oublierComptesAbsents();
  } catch {
    // stockage illisible : la relance continue
  }
  const envois = [];
  for (const profil of profilsDeLAppareil()) {
    if (envoisEnAttente(profil).length > 0) envois.push(envoyerEnAttente(profil));
    if (reglagesEnAttente(profil)) envois.push(envoyerReglagesEnAttente(profil));
    if (envoisAlbumEnAttente(profil).length > 0) envois.push(envoyerAlbumEnAttente(profil));
  }
  await Promise.allSettled(envois);
  replanifier();
}

// Abonne la relance aux événements du navigateur et active le renvoi périodique ; renvoie la fonction de désabonnement.
// `minuterie` injectable (tests) : { planifier(fn, ms) → identifiant, annuler(identifiant) }.
export function demarrerRenvoiAutomatique(
  fenetre = globalThis.window,
  doc = globalThis.document,
  minuterie = { planifier: (fn, ms) => globalThis.setTimeout(fn, ms), annuler: (id) => globalThis.clearTimeout(id) },
) {
  const etat = {
    ...minuterie,
    peutPlanifier: () => fenetre?.navigator?.onLine !== false && doc?.visibilityState !== 'hidden',
    minuteur: null,
    essai: 0,
  };
  if (periodique && periodique.minuteur !== null) periodique.annuler(periodique.minuteur);
  periodique = etat;
  const relancer = () => {
    etat.essai = 0; // événement réel (réseau revenu, retour dans l'application) : délais repartis du début
    relancerEnvois();
  };
  const siVisible = () => {
    if (doc?.visibilityState !== 'hidden') relancer();
    else if (etat.minuteur !== null) {
      etat.annuler(etat.minuteur);
      etat.minuteur = null;
    }
  };
  fenetre?.addEventListener('online', relancer);
  doc?.addEventListener('visibilitychange', siVisible);
  return () => {
    fenetre?.removeEventListener('online', relancer);
    doc?.removeEventListener('visibilitychange', siVisible);
    if (etat.minuteur !== null) etat.annuler(etat.minuteur);
    etat.minuteur = null;
    if (periodique === etat) periodique = null;
  };
}
