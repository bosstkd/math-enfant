// Jeux faits sur l'appareil sans profil (story #328) : règles pures d'ajout au profil d'un enfant, sans stockage.
// Après une déconnexion volontaire (ou sur un appareil jamais relié à un compte une fois la 1re migration faite), les
// jeux s'ouvrent sans profil : progression et album sont rangés sous les clés de base, jamais envoyés. Le parent
// connecté peut les ajouter au profil d'un enfant ; rien n'est écrasé :
// - niveau : le plus haut des deux (jamais de baisse ; le serveur revérifie avec les séries envoyées) ;
// - cumul : additionné ; dernière série : celle de l'appareil si elle existe (elle est envoyée en dernier) ;
// - album : nombres additionnés ;
// - envois : ceux de l'appareil placés après ceux du profil, avec le profil et le compte du profil, et des numéros
//   de série qui suivent ceux du profil (anti-doublon du serveur : un numéro déjà reçu serait ignoré).
import { NIVEAU_MIN, additionnerTotaux, niveauValide, totauxValides } from './progression.js';

/** Jeux de l'appareil à proposer : `{ calculs, autocollants }`, ou null s'il n'y a rien à ajouter. */
export function resumeJeuxAppareil({ niveaux = {}, totaux = {}, album = {}, envois = [], envoisAlbum = [] }) {
  const calculs = Object.values(totaux).reduce((n, t) => n + totauxValides(t).exercices, 0);
  const autocollants = Object.values(album).reduce((n, c) => n + (Number.isSafeInteger(c) && c > 0 ? c : 0), 0);
  const niveauGagne = Object.values(niveaux).some((n) => niveauValide(n) > NIVEAU_MIN);
  if (calculs === 0 && autocollants === 0 && !niveauGagne && envois.length === 0 && envoisAlbum.length === 0) return null;
  return { calculs, autocollants };
}

/** Niveaux : le plus haut de chaque notion. */
export function fusionnerNiveaux(profil = {}, appareil = {}) {
  const ids = new Set([...Object.keys(profil), ...Object.keys(appareil)]);
  return Object.fromEntries(
    [...ids].map((id) => [id, Math.max(niveauValide(profil[id] ?? NIVEAU_MIN), niveauValide(appareil[id] ?? NIVEAU_MIN))]),
  );
}

/** Cumuls : additionnés notion par notion. */
export function fusionnerCumuls(profil = {}, appareil = {}) {
  const ids = new Set([...Object.keys(profil), ...Object.keys(appareil)]);
  return Object.fromEntries(
    [...ids].map((id) => [id, additionnerTotaux(totauxValides(profil[id]), totauxValides(appareil[id]))]),
  );
}

/** Dernières séries : celle de l'appareil si elle existe, sinon celle du profil. */
export function fusionnerDernieresSeries(profil = {}, appareil = {}) {
  const ids = new Set([...Object.keys(profil), ...Object.keys(appareil)]);
  return Object.fromEntries([...ids].map((id) => [id, appareil[id] ?? profil[id] ?? null]));
}

/** Albums : nombres additionnés. */
export function fusionnerAlbums(profil = {}, appareil = {}) {
  const resultat = { ...profil };
  for (const [id, n] of Object.entries(appareil)) resultat[id] = (resultat[id] ?? 0) + n;
  return resultat;
}

/**
 * Envois de l'appareil repris par le profil : `{ envois, dernierNumero }`. Chaque série reçoit le numéro suivant
 * `dernierNumero` (dernier numéro du profil) ; `profil`/`compte` = ceux du profil.
 */
export function reprendreEnvois(envoisAppareil, { profil, compte, dernierNumero = 0 }) {
  let numero = Number.isSafeInteger(dernierNumero) && dernierNumero > 0 ? dernierNumero : 0;
  const envois = envoisAppareil.map((e) => {
    const repris = { ...e, profil, compte };
    if (e.serie) {
      numero += 1;
      repris.serie = { ...e.serie, numero };
    }
    return repris;
  });
  return { envois, dernierNumero: numero };
}
