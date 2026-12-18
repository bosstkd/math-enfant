// Migration des données locales de l'appareil (story #258). Aucun texte ici.
// Avant les profils d'enfants, la progression, l'album, les réglages et le choix du son étaient rangés sous des clés
// sans profil. À la première liste de profils lue pour le compte connecté sur cet appareil, ces données sont
// rattachées au PREMIER profil du compte (le plus ancien) :
// - une seule fois : marqueur `maths-en-jouant.migration-profils` = identifiant du profil cible ; relancée, sans effet ;
// - rien n'est effacé : chaque valeur passe de la clé sans profil à la clé du profil ; si ce profil a déjà sa propre
//   valeur pour cette clé, la donnée sans profil est laissée telle quelle (le nombre de clés ne change jamais).
import { CLES_ALBUM } from './album.js';
import { CLE_MODE_DIZAINES, CLE_PARTIES } from './parties.js';
import { CLE_SON_ENFANT } from './preferenceSon.js';
import { CLES_PROGRESSION } from './progression.js';
import { CLE_REGLAGES } from './reglages.js';
import { cleDuProfil, ecrire, effacer, lire } from './stockage.js';

export const CLE_MIGRATION_PROFILS = 'maths-en-jouant.migration-profils';
// Toutes les données de jeu rangées par profil (story #282 : parties en cours et dernier mode des dizaines compris).
export const CLES_PAR_PROFIL = Object.freeze([
  ...CLES_PROGRESSION,
  ...CLES_ALBUM,
  CLE_REGLAGES,
  CLE_SON_ENFANT,
  CLE_PARTIES,
  CLE_MODE_DIZAINES,
]);

/** Profil auquel les données de l'appareil ont été rattachées, ou null si la migration n'est pas encore faite. */
export const migrationFaite = () => lire(CLE_MIGRATION_PROFILS);

/**
 * Rattache les données sans profil au premier profil de `profils` (liste du compte, du plus ancien au plus récent).
 * Renvoie `{ etat: 'faite' | 'deja-faite' | 'en-attente', profil, deplacees? }` (`en-attente` : aucun profil encore).
 */
export function migrerDonneesAppareil(profils) {
  const deja = migrationFaite();
  if (deja) return { etat: 'deja-faite', profil: deja };
  const cible = Array.isArray(profils) ? profils[0]?.id : null;
  if (!cible) return { etat: 'en-attente', profil: null };
  const deplacees = [];
  for (const base of CLES_PAR_PROFIL) {
    const valeur = lire(base);
    const destination = cleDuProfil(base, cible);
    if (valeur === null || lire(destination) !== null) continue;
    ecrire(destination, valeur);
    effacer(base);
    deplacees.push(base);
  }
  ecrire(CLE_MIGRATION_PROFILS, cible);
  return { etat: 'faite', profil: cible, deplacees };
}

/** Profil supprimé par le parent : ses données locales sur cet appareil sont effacées avec lui (comme sur le serveur). */
export function effacerDonneesProfil(profil) {
  if (!profil) return;
  for (const base of CLES_PAR_PROFIL) effacer(cleDuProfil(base, profil));
}
