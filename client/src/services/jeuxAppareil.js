// Jeux faits sur cet appareil sans profil (story #328). Aucun texte ici (messages : components/JeuxSansProfil.jsx).
// Sans compte connu (déconnexion volontaire du parent, story #320), les jeux s'ouvrent sans profil : progression et
// album restent sous les clés de base de l'appareil, jamais envoyés. Une fois la 1re migration de l'appareil faite
// (services/migrationAppareil.js, une seule fois), rien ne les rattachait plus à un profil : le parent connecté les
// ajoute désormais au profil d'enfant de son choix (règles pures : logique/jeuxAppareil.js). Ils partent ensuite vers
// le serveur par les files ordinaires du profil, et quittent les clés de l'appareil (la proposition disparaît).
// Réglages, choix du son, parties en cours et dernier mode des dizaines de l'appareil restent à l'appareil : ce sont
// les préférences des jeux ouverts sans profil, pas des progrès.
import {
  fusionnerAlbums,
  fusionnerCumuls,
  fusionnerDernieresSeries,
  fusionnerNiveaux,
  resumeJeuxAppareil,
  reprendreEnvois,
} from '../logique/jeuxAppareil.js';
import { compacterEnvois } from '../logique/progression.js';
import { CLE_ALBUM, CLE_ENVOIS_ALBUM, ENVOIS_ALBUM_MAX, albumLocal, envoisAlbumEnAttente, envoyerAlbumEnAttente } from './album.js';
import { compteConnu, compteDeLEnvoi } from './compteAppareil.js';
import { migrationFaite } from './migrationAppareil.js';
import {
  CLE_ENVOIS,
  CLE_NIVEAUX,
  CLE_NUMERO_SERIE,
  CLE_SERIES,
  CLE_TOTAUX,
  envoisEnAttente,
  envoyerEnAttente,
  niveauxLocaux,
  seriesLocales,
  totauxLocaux,
} from './progression.js';
import { cleDuProfil, ecrire, effacer, lire } from './stockage.js';

// Clés de base effacées une fois les jeux ajoutés à un profil.
export const CLES_JEUX_APPAREIL = Object.freeze([CLE_NIVEAUX, CLE_SERIES, CLE_TOTAUX, CLE_ENVOIS, CLE_NUMERO_SERIE, CLE_ALBUM, CLE_ENVOIS_ALBUM]);

const sansNulles = (objet) => Object.fromEntries(Object.entries(objet).filter(([, v]) => v !== null));

function jeuxDe(profil) {
  return {
    niveaux: niveauxLocaux(profil),
    series: sansNulles(seriesLocales(profil)),
    totaux: totauxLocaux(profil),
    album: albumLocal(profil),
    envois: envoisEnAttente(profil),
    envoisAlbum: envoisAlbumEnAttente(profil),
  };
}

/**
 * Jeux faits sur l'appareil sans profil : `{ calculs, autocollants }`, ou null s'il n'y a rien à ajouter. Tant que
 * la 1re migration de l'appareil n'est pas faite, null : elle les rangera d'elle-même dans le 1er profil du compte.
 */
export const jeuxDeLAppareil = () => (migrationFaite() ? resumeJeuxAppareil(jeuxDe(null)) : null);

/**
 * Ajoute les jeux de l'appareil au profil d'enfant `profil` (compte connecté). Renvoie `{ statut: 'ajoutes' | 'aucun' | 'deconnecte' }`
 * (`deconnecte` : aucun compte connu sur l'appareil, rien n'est ajouté).
 * L'ajout est local et immédiat ; l'envoi au serveur suit par les files du profil (hors ligne : il attend).
 */
export async function ajouterJeuxAppareil(profil) {
  if (!profil) return { statut: 'aucun' };
  const appareil = jeuxDe(null);
  if (!resumeJeuxAppareil(appareil)) return { statut: 'aucun' };
  // Compte du profil exigé : une file sans compte partirait sous n'importe quel compte connecté (story #259).
  if (!compteConnu()) return { statut: 'deconnecte' };
  const cible = jeuxDe(profil);
  const compte = compteDeLEnvoi(profil);
  const dernierNumero = Number(lire(cleDuProfil(CLE_NUMERO_SERIE, profil))) || 0;
  const repris = reprendreEnvois(appareil.envois, { profil, compte, dernierNumero });
  const ecrireJson = (base, valeur) => ecrire(cleDuProfil(base, profil), JSON.stringify(valeur));

  ecrireJson(CLE_NIVEAUX, fusionnerNiveaux(cible.niveaux, appareil.niveaux));
  ecrireJson(CLE_SERIES, fusionnerDernieresSeries(cible.series, appareil.series));
  ecrireJson(CLE_TOTAUX, fusionnerCumuls(cible.totaux, appareil.totaux));
  ecrireJson(CLE_ENVOIS, compacterEnvois([...cible.envois, ...repris.envois]));
  if (repris.dernierNumero > 0) ecrire(cleDuProfil(CLE_NUMERO_SERIE, profil), String(repris.dernierNumero));
  ecrireJson(CLE_ALBUM, fusionnerAlbums(cible.album, appareil.album));
  const envoisAlbum = appareil.envoisAlbum.map((e) => ({ ...e, profil, compte }));
  ecrireJson(CLE_ENVOIS_ALBUM, [...cible.envoisAlbum, ...envoisAlbum].slice(-ENVOIS_ALBUM_MAX));
  for (const base of CLES_JEUX_APPAREIL) effacer(base);

  await Promise.all([envoyerEnAttente(profil).catch(() => {}), envoyerAlbumEnAttente(profil).catch(() => {})]);
  return { statut: 'ajoutes' };
}
