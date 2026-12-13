import { OPERATIONS } from '../data/operations.js';

// Réglages du mode parent : opérations proposées à l'enfant. Il en reste toujours au moins une.
export const TOUTES_OPERATIONS = OPERATIONS.map((op) => op.id);

// Ramène une liste quelconque à des opérations connues, sans doublon, dans l'ordre canonique ;
// liste vide ou illisible → toutes les opérations.
export function operationsActivesValides(liste) {
  if (!Array.isArray(liste)) return [...TOUTES_OPERATIONS];
  const actives = TOUTES_OPERATIONS.filter((id) => liste.includes(id));
  return actives.length > 0 ? actives : [...TOUTES_OPERATIONS];
}

// Active ou désactive une opération ; la dernière opération active ne peut pas être désactivée.
export function basculerOperation(actives, id) {
  const valides = operationsActivesValides(actives);
  if (!TOUTES_OPERATIONS.includes(id)) return valides;
  if (valides.includes(id)) {
    return valides.length > 1 ? valides.filter((x) => x !== id) : valides;
  }
  return operationsActivesValides([...valides, id]);
}

export const peutDesactiver = (actives, id) => {
  const valides = operationsActivesValides(actives);
  return !valides.includes(id) || valides.length > 1;
};
