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

// Dernier mode du jeu « Dizaines et unités » touché (local seulement) : le jeu rouvre sur ce mode, donc sur sa
// partie en cours (clé `dizaines-` + mode). Validé par `modeDizainesValide` (logique/dizaines.js).
export const CLE_MODE_DIZAINES = 'maths-en-jouant.mode-dizaines';
export const lireModeDizaines = () => lire(CLE_MODE_DIZAINES);
export const ecrireModeDizaines = (mode) => ecrire(CLE_MODE_DIZAINES, mode);
