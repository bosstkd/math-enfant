// Règle de passage de niveau commune au client (client/src/logique/progression.js : `bilanSerie`) et au serveur
// (server/src/progression.js : `niveauRetenu`, revérification). Source unique : toute évolution se fait ici.
// JavaScript pur (ES module), sans dépendance.

export const NIVEAU_MIN = 1;
export const NIVEAU_MAX = 3;
export const TAILLE_SERIE = 5; // calculs par série
export const SEUIL_MONTEE = 4; // ≥ 4 réussis du premier coup sur 5 : niveau suivant débloqué

// Vrai si la série (nombre de calculs réussis du premier coup) débloque le niveau suivant.
export const serieReussie = (bonnes) => Number.isInteger(bonnes) && bonnes >= SEUIL_MONTEE;

// Niveau atteint après une série jouée au niveau `niveau` : le suivant si la série est réussie (plafonné à
// NIVEAU_MAX), sinon le même. Jamais de baisse.
export const niveauApresSerie = (niveau, bonnes) => (serieReussie(bonnes) ? Math.min(niveau + 1, NIVEAU_MAX) : niveau);
