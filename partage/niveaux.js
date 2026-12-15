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

// La règle de montée est écrite UNE seule fois (`regleNiveau`) avec quelques opérations élémentaires, fournies
// soit en JavaScript (`CALCUL_JS` : client, serveur sans base), soit en expressions d'agrégation MongoDB
// (`CALCUL_MONGO` : le serveur la fait évaluer par la base dans une mise à jour atomique). Changer la forme de la
// règle se fait donc ici seulement ; une nouvelle opération élémentaire doit être ajoutée aux deux tables
// (même clés, testé) et à l'évaluateur des tests d'équivalence (server/test/progression.test.js).
export const NIVEAUX = Array.from({ length: NIVEAU_MAX - NIVEAU_MIN + 1 }, (_, i) => NIVEAU_MIN + i);

export const CALCUL_JS = {
  niveauLu: (v) => (NIVEAUX.includes(v) ? v : NIVEAU_MIN), // valeur enregistrée illisible → niveau 1
  si: (condition, alors, sinon) => (condition ? alors : sinon),
  auPlus: (a, b) => a <= b,
  max: (a, b) => Math.max(a, b),
  avec: (valeur, suite) => suite(valeur), // nomme une valeur intermédiaire (évite de la recopier)
};

export const CALCUL_MONGO = {
  niveauLu: (v) => ({ $cond: [{ $in: [v, NIVEAUX] }, v, NIVEAU_MIN] }),
  si: (condition, alors, sinon) => ({ $cond: [condition, alors, sinon] }),
  auPlus: (a, b) => ({ $lte: [a, b] }),
  max: (a, b) => ({ $max: [a, b] }),
  avec: (valeur, suite) => ({ $let: { vars: { actuel: valeur }, in: suite('$$actuel') } }),
};

// Niveau atteint en rejouant les séries réussies `niveaux` (croissants) à partir du niveau enregistré `stocke` :
// une série réussie jouée au niveau atteint (ou en dessous) débloque le suivant, plafonné par `plafond`
// (niveau demandé par le client) et NIVEAU_MAX. Jamais de baisse. `calcul` : CALCUL_JS (nombre) ou CALCUL_MONGO
// (`stocke` = '$niveau' → expression MongoDB).
export function regleNiveau(stocke, niveaux, plafond = NIVEAU_MAX, calcul = CALCUL_JS) {
  return niveaux.reduce(
    (atteint, n) =>
      calcul.avec(atteint, (actuel) =>
        calcul.si(calcul.auPlus(n, actuel), calcul.max(actuel, Math.min(n + 1, plafond, NIVEAU_MAX)), actuel),
      ),
    calcul.niveauLu(stocke),
  );
}

// Forme JavaScript (niveau `actuel` déjà valide).
export const niveauApresReussites = (actuel, niveaux, plafond = NIVEAU_MAX) => regleNiveau(actuel, niveaux, plafond);
