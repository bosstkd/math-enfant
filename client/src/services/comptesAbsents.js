// Oubli des comptes parents absents de l'appareil (story #282). Aucun texte ici.
// Un compte qui n'a pas été vu depuis DELAI_COMPTE_ABSENT_MS (90 jours : ni session, ni partie d'un de ses profils) et
// qui n'est pas le compte connu de l'appareil : chacun de ses profils est oublié sur l'appareil — files d'envoi
// (séries, autocollants, réglages en attente), progrès, album, parties en cours —, comme à la suppression d'un profil.
// Ce qui a déjà été reçu par le serveur reste dans le compte ; seul ce qui attendait encore sur l'appareil est perdu.
// Lancé par le renvoi automatique (services/renvoi.js) avant chaque relance des files.
import { comptesAbsents } from '../logique/comptesAbsents.js';
import {
  compteConnu, comptesVus, detacherProfil, noterCompteVu, oublierComptesVus, rattachements,
} from './compteAppareil.js';
import { joueurActif, joueursMemorises, memoriserJoueurs, oublierJoueurActif } from './joueurs.js';
import { effacerDonneesProfil } from './migrationAppareil.js';

/** Oublie les comptes absents ; renvoie `{ comptes, profils }` oubliés (listes vides le plus souvent). */
export function oublierComptesAbsents(maintenant = Date.now()) {
  const table = rattachements();
  const comptes = [...new Set(Object.values(table))];
  const vus = comptesVus();
  // compte découvert sans date (données d'avant cette version) : son délai commence maintenant
  for (const compte of comptes) if (!(compte in vus)) noterCompteVu(compte, maintenant);
  const absents = comptesAbsents({ vus: comptesVus(), comptes, connu: compteConnu(), maintenant });
  if (absents.length === 0) return { comptes: [], profils: [] };
  const profils = Object.keys(table).filter((p) => absents.includes(table[p]));
  for (const profil of profils) {
    effacerDonneesProfil(profil);
    detacherProfil(profil);
  }
  const memorises = joueursMemorises();
  if (memorises?.some((j) => profils.includes(j.id))) memoriserJoueurs(memorises.filter((j) => !profils.includes(j.id)));
  if (profils.includes(joueurActif()?.id)) oublierJoueurActif();
  oublierComptesVus(absents);
  return { comptes: absents, profils };
}
