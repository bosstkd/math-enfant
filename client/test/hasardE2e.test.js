// @vitest-environment node
// Hasard figé des tests navigateur (e2e/hasard.js) : calculé avec le vrai générateur, jamais codé en dur.
import { describe, expect, it } from 'vitest';
import { hasardAvecRetenue, hasardConstant } from '../e2e/hasard.js';
import { genererExercice, genererSerie } from '../src/logique/generateur.js';
import { sceneRetenue } from '../src/logique/retenue.js';

describe('Hasard figé des tests e2e', () => {
  it.each([
    ['addition', 'regroupement'],
    ['soustraction', 'echange'],
  ])('%s : la valeur trouvée donne un calcul avec retenue (%s), identique sur toute la série', (operation, type) => {
    const { valeur, exercice } = hasardAvecRetenue(operation, type);
    expect(valeur).toBeGreaterThan(0);
    expect(valeur).toBeLessThan(1);
    expect(sceneRetenue(exercice).type).toBe(type);
    const serie = genererSerie(operation, 1, () => valeur);
    expect(serie.every((e) => e.enonce === exercice.enonce)).toBe(true);
    expect(genererExercice(operation, 1, () => valeur)).toEqual(exercice);
  });

  it('suit le générateur : une autre condition donne une autre valeur ; condition impossible → erreur claire', () => {
    const grand = hasardConstant('addition', 1, (e) => e.resultat >= 15);
    expect(grand.exercice.resultat).toBeGreaterThanOrEqual(15);
    expect(() => hasardConstant('addition', 1, () => false)).toThrow(/Aucun hasard constant/);
  });
});
