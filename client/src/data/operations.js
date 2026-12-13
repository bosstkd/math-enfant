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
