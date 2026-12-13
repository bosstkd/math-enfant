// Les quatre opérations proposées à l'enfant. `id` sert dans l'URL (/operation/:id).
export const OPERATIONS = [
  { id: 'addition', libelle: 'Addition', symbole: '+', couleur: '#ff8fab' },
  { id: 'soustraction', libelle: 'Soustraction', symbole: '−', couleur: '#5ec8f2' },
  { id: 'multiplication', libelle: 'Multiplication', symbole: '×', couleur: '#7bd389' },
  { id: 'division', libelle: 'Division', symbole: '÷', couleur: '#ffb347' },
];

export function trouverOperation(id) {
  return OPERATIONS.find((op) => op.id === id);
}

// Jeu « Dizaines et unités » : suivi dans la progression comme une notion à part entière (`id` = clé de progression),
// mais ce n'est pas une opération (pas de réglage parent propre : proposé si l'addition ou la soustraction est active).
export const JEU_DIZAINES = { id: 'dizaines', libelle: 'Dizaines et unités', symbole: '10', couleur: '#b388eb' };

// Notions du tableau de progression (et clés de progression) : les quatre opérations puis le jeu des dizaines.
export const NOTIONS = [...OPERATIONS, JEU_DIZAINES];
