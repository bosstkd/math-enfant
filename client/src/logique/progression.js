// Règle de passage de niveau (logique pure, sans React).
// Une série compte les calculs réussis du premier coup (« Réessayer » ne change pas le bilan).

export const NIVEAU_MIN = 1;
export const NIVEAU_MAX = 3;
export const SEUIL_MONTEE = 4; // ≥ 4 bonnes réponses sur 5 : niveau suivant
export const SEUIL_REJOUER = 2; // ≤ 2 bonnes réponses sur 5 : on propose de rejouer le même niveau

// Ramène une valeur quelconque à un niveau valide (1 par défaut).
export function niveauValide(valeur) {
  const n = Number(valeur);
  if (!Number.isInteger(n)) return NIVEAU_MIN;
  return Math.min(NIVEAU_MAX, Math.max(NIVEAU_MIN, n));
}

// Bilan d'une série : { niveau, issue }. Jamais de rétrogradation.
// issue : 'monte' (niveau suivant débloqué), 'sommet' (déjà au niveau max),
//         'continue' (3 sur 5 : même niveau), 'rejouer' (≤ 2 : rejouer le même niveau).
export function bilanSerie(niveau, bonnes) {
  const actuel = niveauValide(niveau);
  if (bonnes >= SEUIL_MONTEE) {
    return actuel < NIVEAU_MAX ? { niveau: actuel + 1, issue: 'monte' } : { niveau: actuel, issue: 'sommet' };
  }
  if (bonnes <= SEUIL_REJOUER) return { niveau: actuel, issue: 'rejouer' };
  return { niveau: actuel, issue: 'continue' };
}

// Messages de Pilou en fin de série (une phrase, aucun mot négatif, aucun score).
export const MESSAGES_FIN = {
  monte: 'Bravo, nouveau niveau débloqué !',
  sommet: 'Champion, tu es tout en haut !',
  continue: 'Bien joué, encore une série ?',
  rejouer: 'On rejoue ce niveau ensemble ?',
};

// Libellé du bouton de fin de série.
export const BOUTONS_FIN = {
  monte: 'Continuer',
  sommet: 'Rejouer',
  continue: 'Rejouer',
  rejouer: 'Rejouer',
};
