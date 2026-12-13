import { IDS_AUTOCOLLANTS } from '../../../partage/referentiel.js';

// Les 24 autocollants de l'album. Identifiants : référentiel commun au serveur (partage/referentiel.js).
// Ici, seulement l'affichage : `nom` (lu par les lecteurs d'écran) et `couleur` de la pastille.
// Le dessin SVG porte le même nom que l'identifiant (`dessin`, voir components/Dessin.jsx).
const AFFICHAGE = {
  soleil: { nom: 'Soleil', couleur: '#ffd166' },
  'arc-en-ciel': { nom: 'Arc-en-ciel', couleur: '#a0e7e5' },
  etoile: { nom: 'Étoile', couleur: '#cdb4db' },
  lune: { nom: 'Lune', couleur: '#bde0fe' },
  fusee: { nom: 'Fusée', couleur: '#ffafcc' },
  planete: { nom: 'Planète', couleur: '#ffc8dd' },
  chat: { nom: 'Chat', couleur: '#ffe5b4' },
  chien: { nom: 'Chien', couleur: '#caffbf' },
  lapin: { nom: 'Lapin', couleur: '#fdffb6' },
  panda: { nom: 'Panda', couleur: '#9bf6ff' },
  renard: { nom: 'Renard', couleur: '#ffd6a5' },
  tortue: { nom: 'Tortue', couleur: '#b9fbc0' },
  papillon: { nom: 'Papillon', couleur: '#a0c4ff' },
  coccinelle: { nom: 'Coccinelle', couleur: '#ffadad' },
  poisson: { nom: 'Poisson', couleur: '#8ecae6' },
  dauphin: { nom: 'Dauphin', couleur: '#bdb2ff' },
  licorne: { nom: 'Licorne', couleur: '#ffc6ff' },
  dinosaure: { nom: 'Dinosaure', couleur: '#d0f4de' },
  fleur: { nom: 'Fleur', couleur: '#fcf6bd' },
  arbre: { nom: 'Arbre', couleur: '#e9f5db' },
  fraise: { nom: 'Fraise', couleur: '#ffcad4' },
  gateau: { nom: 'Gâteau', couleur: '#f1c0e8' },
  ballon: { nom: 'Ballon', couleur: '#cfbaf0' },
  couronne: { nom: 'Couronne', couleur: '#fbf8cc' },
};

export const AUTOCOLLANTS = IDS_AUTOCOLLANTS.map((id) => ({ id, dessin: id, ...AFFICHAGE[id] }));

export { IDS_AUTOCOLLANTS };

export function trouverAutocollant(id) {
  return AUTOCOLLANTS.find((a) => a.id === id);
}
