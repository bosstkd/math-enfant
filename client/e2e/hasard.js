// Hasard figé pour les tests navigateur, calculé à partir du vrai générateur (aucune valeur codée en dur) :
// si les formules de src/logique/generateur.js changent, la valeur est recalculée d'elle-même.
// Avec un hasard constant, tous les calculs d'une série sont identiques au premier.
import { genererExercice } from '../src/logique/generateur.js';
import { sceneRetenue } from '../src/logique/retenue.js';

// Première valeur constante de Math.random (dans ]0, 1[) qui donne, au niveau voulu, un calcul vérifiant `condition`.
export function hasardConstant(operation, niveau, condition, pas = 0.001) {
  for (let v = pas; v < 1; v += pas) {
    const valeur = Number(v.toFixed(6));
    const exercice = genererExercice(operation, niveau, () => valeur);
    if (condition(exercice)) return { valeur, exercice };
  }
  throw new Error(`Aucun hasard constant ne donne le calcul voulu (${operation}, niveau ${niveau})`);
}

// Calcul avec retenue du type attendu (`regroupement` pour +, `echange` pour −).
export const hasardAvecRetenue = (operation, type, niveau = 1) =>
  hasardConstant(operation, niveau, (exercice) => sceneRetenue(exercice)?.type === type);
