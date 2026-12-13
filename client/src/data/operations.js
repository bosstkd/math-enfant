import { ID_DIZAINES, IDS_NOTIONS, IDS_OPERATIONS } from '../../../partage/referentiel.js';

// Les identifiants (opérations, notions) viennent du référentiel commun au serveur : partage/referentiel.js.
// Ici, seulement l'affichage : libellé, symbole et couleur de chaque opération / notion.
const AFFICHAGE = {
  addition: { libelle: 'Addition', symbole: '+', couleur: '#ff8fab' },
  soustraction: { libelle: 'Soustraction', symbole: '−', couleur: '#5ec8f2' },
  multiplication: { libelle: 'Multiplication', symbole: '×', couleur: '#7bd389' },
  division: { libelle: 'Division', symbole: '÷', couleur: '#ffb347' },
  [ID_DIZAINES]: { libelle: 'Dizaines et unités', symbole: '10', couleur: '#b388eb' },
};

const decrire = (id) => ({ id, ...AFFICHAGE[id] });

// Les quatre opérations proposées à l'enfant. `id` sert dans l'URL (/operation/:id).
export const OPERATIONS = IDS_OPERATIONS.map(decrire);

export function trouverOperation(id) {
  return OPERATIONS.find((op) => op.id === id);
}

// Jeu « Dizaines et unités » : suivi dans la progression comme une notion à part entière (`id` = clé de progression),
// mais ce n'est pas une opération (pas de réglage parent propre : proposé si l'addition ou la soustraction est active).
export const JEU_DIZAINES = decrire(ID_DIZAINES);

// Notions du tableau de progression (et clés de progression) : les quatre opérations puis le jeu des dizaines.
export const NOTIONS = IDS_NOTIONS.map(decrire);
