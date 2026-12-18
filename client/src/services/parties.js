import { profilJoue } from './joueurs.js';
import { cleDuProfil, ecrire, effacer, lire } from './stockage.js';

// Parties en cours (local seulement, jamais envoyées) : { [cle]: { niveau, serie, index, premiers, brouillon } },
// rangées PAR PROFIL d'enfant (story #282) : `maths-en-jouant.parties.{profil}` (cleDuProfil) ; un autre enfant du
// même appareil ne reprend jamais la partie d'un autre. Sans profil actif : clé de base (données de l'appareil).
export const CLE_PARTIES = 'maths-en-jouant.parties';

/** Clé locale des parties en cours du profil (défaut : profil actif). */
export const cleParties = (profil = profilJoue()) => cleDuProfil(CLE_PARTIES, profil);

function toutes(profil) {
  try {
    const v = JSON.parse(lire(cleParties(profil)) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export const lirePartie = (cle, profil = profilJoue()) => toutes(profil)[cle] ?? null;

export function ecrirePartie(cle, partie, profil = profilJoue()) {
  ecrire(cleParties(profil), JSON.stringify({ ...toutes(profil), [cle]: partie }));
}

export function effacerPartie(cle, profil = profilJoue()) {
  const parties = toutes(profil);
  if (!(cle in parties)) return;
  delete parties[cle];
  ecrire(cleParties(profil), JSON.stringify(parties));
}

/** Toutes les parties en cours du profil (profil supprimé, compte absent). */
export const effacerParties = (profil) => effacer(cleParties(profil));

// Dernier mode du jeu « Dizaines et unités » touché par le profil (local seulement) : le jeu rouvre sur ce mode,
// donc sur sa partie en cours (clé `dizaines-` + mode). Validé par `modeDizainesValide` (logique/dizaines.js).
export const CLE_MODE_DIZAINES = 'maths-en-jouant.mode-dizaines';
export const cleModeDizaines = (profil = profilJoue()) => cleDuProfil(CLE_MODE_DIZAINES, profil);
export const lireModeDizaines = () => lire(cleModeDizaines());
export const ecrireModeDizaines = (mode) => ecrire(cleModeDizaines(), mode);
