// Garde-fou de la dette « MongoDB 4.4 en fin de vie » (docs/05-dette-technique.md, story #225) : l'API refuse de
// démarrer en production (MISE_EN_PRODUCTION=1) sur un serveur MongoDB dont la branche n'est plus maintenue, et
// l'annonce par un avertissement ailleurs (développement, tests, DevPilot). Logique pure, testée.

// Plus petite branche majeure encore maintenue par l'éditeur au 14/12/2026 (les branches 6.0 et antérieures sont
// en fin de vie). À relever quand une branche atteint sa fin de vie.
export const MAJEURE_MIN_MAINTENUE = 7;

/** Branche majeure d'une version « a.b.c » (buildInfo.version) ; null si illisible. */
export function majeure(version) {
  const m = /^(\d+)\.\d+/.exec(String(version ?? ''));
  return m ? Number(m[1]) : null;
}

/**
 * Décision pour la version du serveur MongoDB connecté :
 *   { niveau: 'ok' } : branche maintenue ;
 *   { niveau: 'avertissement', message } : branche en fin de vie (ou version illisible) hors production ;
 *   { niveau: 'refus', message } : même cas avec MISE_EN_PRODUCTION=1 → l'API s'arrête (code 1).
 */
export function controleVersionServeur(version, env = {}) {
  const n = majeure(version);
  if (n !== null && n >= MAJEURE_MIN_MAINTENUE) return { niveau: 'ok' };
  const production = env.MISE_EN_PRODUCTION === '1';
  const constat =
    n === null
      ? `version du serveur MongoDB illisible (${version ?? 'absente'})`
      : `serveur MongoDB ${version} en fin de vie, sans correctif de sécurité (branches maintenues : ${MAJEURE_MIN_MAINTENUE}.0 et suivantes)`;
  if (production) {
    return {
      niveau: 'refus',
      message: `MISE_EN_PRODUCTION=1 : ${constat}. Monter de version avant toute mise en production (docs/05-dette-technique.md).`,
    };
  }
  return { niveau: 'avertissement', message: `AVERTISSEMENT : ${constat} : interdit en production (MISE_EN_PRODUCTION=1 refusé).` };
}
