// Comptes parents absents de l'appareil (story #282, logique pure). Les séries, autocollants et réglages en attente
// d'un compte ne partent que sous ce compte (story #259). Un compte qui ne revient plus sur l'appareil (appareil
// prêté, compte abandonné) ne garde pas ses files sans limite : après DELAI_COMPTE_ABSENT_MS sans être vu, ses profils
// sont oubliés sur l'appareil (leurs progrès déjà reçus restent sur le serveur).
// « Vu » = session lue ou ouverte pour ce compte, ou série/autocollant produit par l'un de ses profils.

export const JOUR_MS = 24 * 60 * 60 * 1000;
export const DELAI_COMPTE_ABSENT_MS = 90 * JOUR_MS;

/** Table `{ compte: date (ms) }` valide : entrées illisibles écartées. */
export function vusValides(brut) {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return {};
  return Object.fromEntries(
    Object.entries(brut).filter(([c, t]) => typeof c === 'string' && c !== '' && Number.isFinite(t) && t >= 0),
  );
}

/**
 * Comptes à oublier parmi `comptes` (comptes des profils rattachés sur l'appareil) : jamais le compte connu de
 * l'appareil (`connu`), jamais un compte sans date (son délai commence quand on le découvre), sinon vu il y a plus de
 * `delai`. Une date dans le futur (horloge de l'appareil reculée) ne rend jamais un compte absent.
 */
export function comptesAbsents({ vus, comptes, connu, maintenant, delai = DELAI_COMPTE_ABSENT_MS }) {
  const table = vusValides(vus);
  return [...new Set(comptes)].filter((c) => c && c !== connu && c in table && maintenant - table[c] > delai);
}
