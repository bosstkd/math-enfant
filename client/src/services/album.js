import { IDS_AUTOCOLLANTS, trouverAutocollant } from '../data/autocollants.js';
import { ajouterAutocollant, albumValide, choisirAutocollant, fusionnerAlbum } from '../logique/album.js';
import { compteDeLEnvoi, compteDuProfil, envoiPermis, suiteEnvoi } from './compteAppareil.js';
import { cleDuProfil, echecTransitoire, ecrire, lire, nouvelUuid, profilJoue, requeteProfil } from './progression.js';

// Album d'autocollants de l'enfant, rattaché au même profil d'enfant que la progression (story #258 : un album par
// profil ; espace enfant = profil actif). Aucune donnée personnelle ; sans profil (null) : album de l'appareil,
// jamais envoyé, rattaché au premier profil du compte à la connexion.
// - Gardé dans le navigateur (affichage immédiat, hors ligne, conservé au rechargement) et sauvegardé par l'API.
// - Chaque autocollant gagné est une attribution identifiée (UUID) placée dans une file d'envois :
//   le serveur ignore un renvoi déjà reçu, un autocollant n'est donc jamais compté deux fois.

export const CLE_ALBUM = 'maths-en-jouant.album'; // { [idAutocollant]: nombre }
export const CLE_ENVOIS_ALBUM = 'maths-en-jouant.envois-album'; // [{ id, autocollant }]
export const ENVOIS_ALBUM_MAX = 100;
export const CLES_ALBUM = Object.freeze([CLE_ALBUM, CLE_ENVOIS_ALBUM]);

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const lireJson = (cle, defaut) => {
  try {
    return JSON.parse(lire(cle) ?? 'null') ?? defaut;
  } catch {
    return defaut;
  }
};

export const albumLocal = (profil = profilJoue()) => albumValide(lireJson(cleDuProfil(CLE_ALBUM, profil), {}));
const ecrireAlbum = (profil, album) => ecrire(cleDuProfil(CLE_ALBUM, profil), JSON.stringify(albumValide(album)));

export function envoisAlbumEnAttente(profil = profilJoue()) {
  const brut = lireJson(cleDuProfil(CLE_ENVOIS_ALBUM, profil), []);
  if (!Array.isArray(brut)) return [];
  return brut.filter((e) => e && FORMAT_UUID.test(e.id) && IDS_AUTOCOLLANTS.includes(e.autocollant));
}
const ecrireEnvois = (profil, envois) =>
  ecrire(cleDuProfil(CLE_ENVOIS_ALBUM, profil), JSON.stringify(envois.slice(-ENVOIS_ALBUM_MAX)));

// Nombre d'attributions en attente par autocollant.
function albumEnAttente(profil) {
  return envoisAlbumEnAttente(profil).reduce((album, e) => ajouterAutocollant(album, e.autocollant), {});
}

// Envoie les attributions en attente du profil, dans l'ordre, sous son compte seulement ; arrêt au premier échec
// transitoire (401 compris), 403/404 sous le bon compte → file abandonnée (profil supprimé), autre refus → retirée.
// Sans profil : rien n’est envoyé.
const envoisEnCours = new Map(); // profil → promesse
async function viderEnvois(profil) {
  for (;;) {
    const [envoi] = envoisAlbumEnAttente(profil);
    if (!envoi) return;
    const compte = envoi.compte ?? compteDuProfil(profil);
    if (!envoiPermis(compte)) return; // autre compte connecté : la file attend le sien (story #259)
    let rep;
    try {
      rep = await requeteProfil(profil, `album/${envoi.autocollant}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: envoi.id }),
      });
    } catch {
      return;
    }
    const suite = await suiteEnvoi(rep.status, compte, profil);
    if (suite === 'garder') return;
    if (suite === 'abandonner') {
      ecrireEnvois(profil, []); // profil supprimé entre-temps
      return;
    }
    ecrireEnvois(profil, envoisAlbumEnAttente(profil).filter((e) => e.id !== envoi.id));
  }
}
export function envoyerAlbumEnAttente(profil = profilJoue()) {
  if (!profil) return Promise.resolve();
  if (!envoisEnCours.has(profil)) {
    envoisEnCours.set(
      profil,
      viderEnvois(profil).finally(() => envoisEnCours.delete(profil)),
    );
  }
  return envoisEnCours.get(profil);
}

// Fin de série terminée : choisit un autocollant (manquants d'abord, sans regarder le score), l'ajoute
// à l'album local, le met en file d'envoi et renvoie sa description (`{ id, nom, dessin, couleur }`).
export function gagnerAutocollant(aleatoire = Math.random, profil = profilJoue()) {
  const album = albumLocal(profil);
  const id = choisirAutocollant(album, aleatoire);
  ecrireAlbum(profil, ajouterAutocollant(album, id));
  ecrireEnvois(profil, [...envoisAlbumEnAttente(profil), { id: nouvelUuid(), autocollant: id, profil, compte: profil ? compteDeLEnvoi(profil) : null }]);
  envoyerAlbumEnAttente(profil).catch(() => {});
  return trouverAutocollant(id);
}

// Vide la file puis lit l'album du serveur et le fusionne (`fusionnerAlbum`).
// Synchronise puis renvoie `{ album, horsConnexion }` (`horsConnexion` : album du serveur illisible — réseau absent
// ou échec transitoire — ; l'album local est alors renvoyé tel quel).
export async function chargerAlbum(profil = profilJoue()) {
  if (!profil) return { album: albumLocal(null), horsConnexion: true };
  try {
    await envoyerAlbumEnAttente(profil);
    const rep = await requeteProfil(profil, 'album', { headers: { Accept: 'application/json' } });
    if (!rep.ok) return { album: albumLocal(profil), horsConnexion: echecTransitoire(rep.status) };
    const { autocollants } = (await rep.json()) ?? {};
    ecrireAlbum(profil, fusionnerAlbum(albumLocal(profil), autocollants, albumEnAttente(profil)));
  } catch {
    // hors ligne : l'album local suffit
    return { album: albumLocal(profil), horsConnexion: true };
  }
  return { album: albumLocal(profil), horsConnexion: false };
}

export async function synchroniserAlbum(profil = profilJoue()) {
  return (await chargerAlbum(profil)).album;
}
