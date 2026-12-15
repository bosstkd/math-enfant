import ileAddition from '../assets/mondes/addition.svg';
import foretSoustraction from '../assets/mondes/soustraction.svg';
import montMultiplication from '../assets/mondes/multiplication.svg';
import chateauDivision from '../assets/mondes/division.svg';
import { IDS_OPERATIONS } from '../../../partage/referentiel.js';

// Carte d'aventure (story #237) : un monde par opération, avec un nom court et son illustration (fichier SVG fourni
// avec l'application, importé par Vite : aucune image chargée depuis l'extérieur). Le décor des écrans de
// l'opération (couleur dominante + illustration de fond) vient du thème : --couleur-<op> et --fond-monde-<op>.
const DESCRIPTION = {
  addition: { nom: 'Île Plus', image: ileAddition, fond: 'var(--fond-monde-addition)' },
  soustraction: { nom: 'Forêt Moins', image: foretSoustraction, fond: 'var(--fond-monde-soustraction)' },
  multiplication: { nom: 'Mont Fois', image: montMultiplication, fond: 'var(--fond-monde-multiplication)' },
  division: { nom: 'Château Partage', image: chateauDivision, fond: 'var(--fond-monde-division)' },
};

export const MONDES = Object.fromEntries(IDS_OPERATIONS.map((id) => [id, { id, ...DESCRIPTION[id] }]));

export function mondeDe(idOperation) {
  return MONDES[idOperation] ?? null;
}

// Style d'un écran du monde : couleur dominante et fond de l'opération (variables du thème).
export function styleMonde(operation) {
  return { '--couleur': operation.couleur, '--fond-monde': MONDES[operation.id].fond };
}
