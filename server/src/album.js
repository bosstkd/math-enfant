// Album d'autocollants de l'enfant, rattaché au profil anonyme (même UUID que la progression).
// Collection `albums` : { profilId (unique), autocollants: { [id]: nombre }, idsAttributions: [UUID] (100 derniers),
// creeLe, misAJourLe }. Chaque autocollant gagné (fin de série, choisi par le client) arrive avec un identifiant
// d'attribution : un renvoi (réponse perdue) n'est compté qu'une fois. Aucun score n'est reçu ni stocké.

// Identifiants des 24 autocollants (mêmes que client/src/data/autocollants.js, vérifié par les tests).
export const AUTOCOLLANTS = [
  'soleil', 'arc-en-ciel', 'etoile', 'lune', 'fusee', 'planete', 'chat', 'chien', 'lapin', 'panda', 'renard', 'tortue',
  'papillon', 'coccinelle', 'poisson', 'dauphin', 'licorne', 'dinosaure', 'fleur', 'arbre', 'fraise', 'gateau', 'ballon',
  'couronne',
];
export const COLLECTION_ALBUMS = 'albums';
export const IDS_ATTRIBUTIONS_GARDES = 100;

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const autocollantValide = (id) => AUTOCOLLANTS.includes(id);
export const attributionValide = (id) => typeof id === 'string' && FORMAT_UUID.test(id);

// Album renvoyé par l'API : seuls les autocollants connus, avec un nombre entier ≥ 1.
export function albumDepuis(document) {
  const brut = document?.autocollants;
  if (!brut || typeof brut !== 'object') return { autocollants: {} };
  return {
    autocollants: Object.fromEntries(
      AUTOCOLLANTS.filter((id) => Number.isInteger(brut[id]) && brut[id] >= 1).map((id) => [id, brut[id]]),
    ),
  };
}
