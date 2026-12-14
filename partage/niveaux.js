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

// Niveaux des séries réussies portées par un envoi de progression : la série elle-même (si réussie) et les séries
// plus anciennes regroupées avec elle par la file d'envois compactée (`serie.niveauxReussis`, côté client
// `compacterEnvois`). Croissants, distincts, limités à ceux qui débloquent un niveau (< NIVEAU_MAX).
// Le serveur rejoue chacun dans l'ordre : deux séries fusionnées justifient ainsi chacune leur montée.
export function niveauxReussis(serie) {
  if (!serie || typeof serie !== 'object') return [];
  const niveaux = Array.isArray(serie.niveauxReussis) ? [...serie.niveauxReussis] : [];
  if (serieReussie(serie.bonnes)) niveaux.push(serie.niveau);
  return [...new Set(niveaux)]
    .filter((n) => Number.isInteger(n) && n >= NIVEAU_MIN && n < NIVEAU_MAX)
    .sort((a, b) => a - b);
}

// Niveau atteint en rejouant les séries réussies `niveaux` (croissants) à partir du niveau `actuel` : une série
// réussie jouée au niveau atteint (ou en dessous) débloque le suivant, plafonné par `plafond`. Jamais de baisse.
export function niveauApresReussites(actuel, niveaux, plafond = NIVEAU_MAX) {
  let atteint = actuel;
  for (const n of niveaux) if (n <= atteint) atteint = Math.max(atteint, Math.min(n + 1, plafond, NIVEAU_MAX));
  return atteint;
}
