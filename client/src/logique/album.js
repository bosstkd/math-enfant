import { AUTOCOLLANTS, IDS_AUTOCOLLANTS } from '../data/autocollants.js';

// Album d'autocollants : règle d'attribution (pure, sans score) et fusion local / serveur.
// Album = { [idAutocollant]: nombre d'exemplaires obtenus (entier ≥ 1) } ; absent = emplacement vide.

export const NOMBRE_AUTOCOLLANTS = AUTOCOLLANTS.length;

const nombreValide = (n) => Number.isInteger(n) && n >= 1;

// Garde seulement les autocollants connus avec un nombre entier ≥ 1 (illisible → album vide).
export function albumValide(brut) {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return {};
  return Object.fromEntries(IDS_AUTOCOLLANTS.filter((id) => nombreValide(brut[id])).map((id) => [id, brut[id]]));
}

// Autocollants gagnés pour une série : 1 si toutes les questions ont reçu une réponse, sinon 0.
// Le score (bonnes réponses) n'entre jamais en compte : il n'est même pas demandé.
export function autocollantsGagnes({ repondues, total }) {
  return Number.isInteger(total) && total > 0 && repondues >= total ? 1 : 0;
}

// Autocollants encore absents de l'album (ordre de la collection).
export const manquants = (album) => IDS_AUTOCOLLANTS.filter((id) => !nombreValide(album?.[id]));

// Choisit l'autocollant d'une série terminée : au hasard parmi les manquants ;
// album complet → au hasard parmi les 24 (doublon possible). Ne dépend que de l'album et du hasard.
export function choisirAutocollant(album, aleatoire = Math.random) {
  const absents = manquants(album);
  const candidats = absents.length > 0 ? absents : IDS_AUTOCOLLANTS;
  const i = Math.min(candidats.length - 1, Math.floor(aleatoire() * candidats.length));
  return candidats[Math.max(0, i)];
}

// Ajoute un exemplaire à l'album (nouvel objet).
export function ajouterAutocollant(album, id) {
  const actuel = albumValide(album);
  return { ...actuel, [id]: (actuel[id] ?? 0) + 1 };
}

export const albumComplet = (album) => manquants(album).length === 0;

// Fusion sans horloge : pour chaque autocollant, le serveur + les attributions encore en attente,
// ou le local s'il en compte plus (ex. attributions abandonnées par le serveur). Jamais de perte.
export function fusionnerAlbum(local, serveur, enAttente = {}) {
  const l = albumValide(local);
  const s = albumValide(serveur);
  const a = albumValide(enAttente);
  return Object.fromEntries(
    IDS_AUTOCOLLANTS.map((id) => [id, Math.max(l[id] ?? 0, (s[id] ?? 0) + (a[id] ?? 0))]).filter(([, n]) => n > 0),
  );
}
