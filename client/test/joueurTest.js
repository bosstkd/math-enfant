// Aide des tests (story #258) : les données de jeu de l'espace enfant sont celles du profil d'enfant actif.
// `jouerAvecProfil()` choisit un profil (comme un avatar touché sur l'écran des avatars) ; `cle(CLE_…)` donne la clé
// locale de ce profil (`cleDuProfil`). Sans profil actif, les données sont celles de l'appareil (clé de base) et
// rien n'est envoyé au serveur.
import { choisirJoueur, joueursMemorises, memoriserJoueurs } from '../src/services/joueurs.js';
import { cleDuProfil } from '../src/services/stockage.js';

export const JOUEUR_TEST = Object.freeze({ id: '0b5f0e2c-8a5d-4c3e-9f1a-2b3c4d5e6f70', surnom: 'Lou', avatarId: 'chat' });
export const PROFIL_TEST = JOUEUR_TEST.id;
export const AUTRE_JOUEUR = Object.freeze({ id: '7c1e2d3f-4a5b-4c6d-8e7f-90a1b2c3d4e5', surnom: 'Sam', avatarId: 'panda' });

// Profil choisi et connu de l'appareil (liste des profils du compte lue à l'entrée, comme chargerEntree).
export function jouerAvecProfil(joueur = JOUEUR_TEST) {
  const connus = joueursMemorises() ?? [];
  if (!connus.some((j) => j.id === joueur.id)) memoriserJoueurs([...connus, { ...joueur }]);
  choisirJoueur(joueur);
  return joueur.id;
}

export const cle = (base, profil = PROFIL_TEST) => cleDuProfil(base, profil);
