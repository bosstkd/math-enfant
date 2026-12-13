import { lire, ecrire } from './progression.js';

// Parties en cours (local seulement, jamais envoyées) : { [cle]: { niveau, serie, index, premiers, brouillon } }.
export const CLE_PARTIES = 'maths-en-jouant.parties';

function toutes() {
  try {
    const v = JSON.parse(lire(CLE_PARTIES) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export const lirePartie = (cle) => toutes()[cle] ?? null;

export function ecrirePartie(cle, partie) {
  ecrire(CLE_PARTIES, JSON.stringify({ ...toutes(), [cle]: partie }));
}

export function effacerPartie(cle) {
  const parties = toutes();
  if (!(cle in parties)) return;
  delete parties[cle];
  ecrire(CLE_PARTIES, JSON.stringify(parties));
}
