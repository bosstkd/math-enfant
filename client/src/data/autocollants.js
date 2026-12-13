// Les 24 autocollants de l'album (source unique, reprise par le serveur pour valider les identifiants).
// `id` : identifiant stable (stockage et API) ; `nom` : libellé lu par les lecteurs d'écran ;
// `dessin` : illustration (émoji) posée sur une pastille de couleur `couleur` (voir components/Autocollant.jsx).
export const AUTOCOLLANTS = [
  { id: 'soleil', nom: 'Soleil', dessin: '☀️', couleur: '#ffd166' },
  { id: 'arc-en-ciel', nom: 'Arc-en-ciel', dessin: '🌈', couleur: '#a0e7e5' },
  { id: 'etoile', nom: 'Étoile', dessin: '⭐', couleur: '#cdb4db' },
  { id: 'lune', nom: 'Lune', dessin: '🌙', couleur: '#bde0fe' },
  { id: 'fusee', nom: 'Fusée', dessin: '🚀', couleur: '#ffafcc' },
  { id: 'planete', nom: 'Planète', dessin: '🪐', couleur: '#ffc8dd' },
  { id: 'chat', nom: 'Chat', dessin: '🐱', couleur: '#ffe5b4' },
  { id: 'chien', nom: 'Chien', dessin: '🐶', couleur: '#caffbf' },
  { id: 'lapin', nom: 'Lapin', dessin: '🐰', couleur: '#fdffb6' },
  { id: 'panda', nom: 'Panda', dessin: '🐼', couleur: '#9bf6ff' },
  { id: 'renard', nom: 'Renard', dessin: '🦊', couleur: '#ffd6a5' },
  { id: 'tortue', nom: 'Tortue', dessin: '🐢', couleur: '#b9fbc0' },
  { id: 'papillon', nom: 'Papillon', dessin: '🦋', couleur: '#a0c4ff' },
  { id: 'coccinelle', nom: 'Coccinelle', dessin: '🐞', couleur: '#ffadad' },
  { id: 'poisson', nom: 'Poisson', dessin: '🐠', couleur: '#8ecae6' },
  { id: 'dauphin', nom: 'Dauphin', dessin: '🐬', couleur: '#bdb2ff' },
  { id: 'licorne', nom: 'Licorne', dessin: '🦄', couleur: '#ffc6ff' },
  { id: 'dinosaure', nom: 'Dinosaure', dessin: '🦕', couleur: '#d0f4de' },
  { id: 'fleur', nom: 'Fleur', dessin: '🌻', couleur: '#fcf6bd' },
  { id: 'arbre', nom: 'Arbre', dessin: '🌳', couleur: '#e9f5db' },
  { id: 'fraise', nom: 'Fraise', dessin: '🍓', couleur: '#ffcad4' },
  { id: 'gateau', nom: 'Gâteau', dessin: '🧁', couleur: '#f1c0e8' },
  { id: 'ballon', nom: 'Ballon', dessin: '🎈', couleur: '#cfbaf0' },
  { id: 'couronne', nom: 'Couronne', dessin: '👑', couleur: '#fbf8cc' },
];

export const IDS_AUTOCOLLANTS = AUTOCOLLANTS.map((a) => a.id);

export function trouverAutocollant(id) {
  return AUTOCOLLANTS.find((a) => a.id === id);
}
