import { IDS_AUTOCOLLANTS, trouverAutocollant } from '../data/autocollants.js';
import { ajouterAutocollant, albumValide, choisirAutocollant, fusionnerAlbum } from '../logique/album.js';
import { BASE_API_PROFILS, echecTransitoire, ecrire, lire, nouvelUuid, obtenirProfil } from './progression.js';

// Album d'autocollants de l'enfant, rattaché au même profil anonyme que la progression (aucune donnée personnelle).
// - Gardé dans le navigateur (affichage immédiat, hors ligne, conservé au rechargement) et sauvegardé par l'API.
// - Chaque autocollant gagné est une attribution identifiée (UUID) placée dans une file d'envois :
//   le serveur ignore un renvoi déjà reçu, un autocollant n'est donc jamais compté deux fois.

export const CLE_ALBUM = 'maths-en-jouant.album'; // { [idAutocollant]: nombre }
export const CLE_ENVOIS_ALBUM = 'maths-en-jouant.envois-album'; // [{ id, autocollant }]
export const ENVOIS_ALBUM_MAX = 100;

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const lireJson = (cle, defaut) => {
  try {
    return JSON.parse(lire(cle) ?? 'null') ?? defaut;
  } catch {
    return defaut;
  }
};

export const albumLocal = () => albumValide(lireJson(CLE_ALBUM, {}));
const ecrireAlbum = (album) => ecrire(CLE_ALBUM, JSON.stringify(albumValide(album)));

export function envoisAlbumEnAttente() {
  const brut = lireJson(CLE_ENVOIS_ALBUM, []);
  if (!Array.isArray(brut)) return [];
  return brut.filter((e) => e && FORMAT_UUID.test(e.id) && IDS_AUTOCOLLANTS.includes(e.autocollant));
}
const ecrireEnvois = (envois) => ecrire(CLE_ENVOIS_ALBUM, JSON.stringify(envois.slice(-ENVOIS_ALBUM_MAX)));

// Nombre d'attributions en attente par autocollant.
function albumEnAttente() {
  return envoisAlbumEnAttente().reduce((album, e) => ajouterAutocollant(album, e.autocollant), {});
}

const urlAlbum = (profil) => `${BASE_API_PROFILS}/${profil}/album`;

// Envoie les attributions en attente, dans l'ordre ; arrêt au premier échec transitoire, autre refus → retirée.
let envoiEnCours = null;
async function viderEnvois() {
  for (;;) {
    const [envoi] = envoisAlbumEnAttente();
    if (!envoi) return;
    let rep;
    try {
      rep = await fetch(`${urlAlbum(obtenirProfil())}/${envoi.autocollant}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: envoi.id }),
      });
    } catch {
      return;
    }
    if (echecTransitoire(rep.status)) return;
    ecrireEnvois(envoisAlbumEnAttente().filter((e) => e.id !== envoi.id));
  }
}
export function envoyerAlbumEnAttente() {
  if (!envoiEnCours) {
    envoiEnCours = viderEnvois().finally(() => {
      envoiEnCours = null;
    });
  }
  return envoiEnCours;
}

// Fin de série terminée : choisit un autocollant (manquants d'abord, sans regarder le score), l'ajoute
// à l'album local, le met en file d'envoi et renvoie sa description (`{ id, nom, dessin, couleur }`).
export function gagnerAutocollant(aleatoire = Math.random) {
  const album = albumLocal();
  const id = choisirAutocollant(album, aleatoire);
  ecrireAlbum(ajouterAutocollant(album, id));
  ecrireEnvois([...envoisAlbumEnAttente(), { id: nouvelUuid(), autocollant: id }]);
  envoyerAlbumEnAttente().catch(() => {});
  return trouverAutocollant(id);
}

// Vide la file puis lit l'album du serveur et le fusionne (`fusionnerAlbum`).
// Synchronise puis renvoie `{ album, horsConnexion }` (`horsConnexion` : album du serveur illisible — réseau absent
// ou échec transitoire — ; l'album local est alors renvoyé tel quel).
export async function chargerAlbum() {
  try {
    await envoyerAlbumEnAttente();
    const rep = await fetch(urlAlbum(obtenirProfil()), { headers: { Accept: 'application/json' } });
    if (!rep.ok) return { album: albumLocal(), horsConnexion: echecTransitoire(rep.status) };
    const { autocollants } = (await rep.json()) ?? {};
    ecrireAlbum(fusionnerAlbum(albumLocal(), autocollants, albumEnAttente()));
  } catch {
    // hors ligne : l'album local suffit
    return { album: albumLocal(), horsConnexion: true };
  }
  return { album: albumLocal(), horsConnexion: false };
}

export async function synchroniserAlbum() {
  return (await chargerAlbum()).album;
}
