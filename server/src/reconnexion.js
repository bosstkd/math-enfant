// Connexion à MongoDB réessayée SANS LIMITE : l'API reste « non prête » (503, healthcheck en échec)
// tant que la base est absente, puis le devient d'elle-même dès que la base répond — aucun
// redémarrage manuel nécessaire (`restart: unless-stopped` ne relance pas un conteneur « unhealthy »).
// Attente croissante entre deux essais (1 s, 2 s, 4 s… plafonnée à 30 s) pour ne pas saturer la base.
export const DELAI_INITIAL_MS = 1000;
export const DELAI_MAX_MS = 30_000;

/** Attente avant le prochain essai, après l'échec n° `essai` (1, 2, 3…). */
export function delaiReessai(essai, { initial = DELAI_INITIAL_MS, max = DELAI_MAX_MS } = {}) {
  return Math.min(max, initial * 2 ** Math.min(essai - 1, 30));
}

const attendreParDefaut = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

/**
 * Appelle `tenter()` jusqu'à ce qu'il réussisse (résout `true`), ou jusqu'à `arrete()` (résout `false`).
 * `attendre`, `journal` et `arrete` sont injectables (tests).
 */
export async function connecterSansLimite({ tenter, attendre = attendreParDefaut, journal = console, arrete = () => false, ...delais }) {
  for (let essai = 1; !arrete(); essai++) {
    try {
      await tenter();
      return true;
    } catch (err) {
      const delai = delaiReessai(essai, delais);
      journal.warn(`MongoDB indisponible (essai ${essai}, nouvel essai dans ${Math.round(delai / 1000)} s) : ${err.message}`);
      await attendre(delai);
    }
  }
  return false;
}
