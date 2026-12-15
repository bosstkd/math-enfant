// @vitest-environment node
// Partie à valeurs mêlées des tests navigateur (e2e/partieMelee.js) : acceptée telle quelle par l'application.
import { describe, expect, it } from 'vitest';
import { decomposition, partageMele, partieValeursMelees } from '../e2e/partieMelee.js';
import { PARTS_MAX, VALEURS_ARGENT, destinatairesValides, recusParValeur, PARTAGE_VIDE } from '../src/logique/boutique.js';
import { partieValide } from '../src/logique/parties.js';

describe('Partie de boutique à valeurs mêlées (test navigateur)', () => {
  it('décomposition en pièces et billets existants, du plus grand au plus petit', () => {
    expect(decomposition(9)).toEqual([5, 2, 2]);
    for (let n = 1; n <= 100; n += 1) {
      const parts = decomposition(n);
      expect(parts.reduce((s, v) => s + v, 0)).toBe(n);
      expect(parts.every((v) => VALEURS_ARGENT.includes(v))).toBe(true);
    }
  });

  it('partage du niveau 1 : au moins deux valeurs, dont une en double, au plus PARTS_MAX parts', () => {
    const { enfants, chacun, parts } = partageMele(1);
    expect(new Set(parts).size).toBeGreaterThanOrEqual(2);
    expect(new Set(parts).size).toBeLessThan(parts.length);
    expect(parts.length * enfants).toBeLessThanOrEqual(PARTS_MAX);
    expect(enfants * chacun).toBeLessThanOrEqual(20);
  });

  it('acceptée par partieValide (même opération, même niveau) ; réponse juste parmi les propositions', () => {
    const partie = partieValeursMelees(1, () => 0.3);
    const relue = partieValide(JSON.parse(JSON.stringify(partie)), { operation: 'division', niveau: 1 });
    expect(relue).not.toBeNull();
    const [exercice] = relue.serie;
    expect(exercice.parts.reduce((s, v) => s + v, 0)).toBe(exercice.a);
    expect(exercice.a / exercice.b).toBe(exercice.resultat);
    expect(exercice.propositions).toContain(exercice.resultat);
    expect(new Set(exercice.parts).size).toBeGreaterThan(1);
    const donnees = exercice.parts.map((_, i) => i % exercice.enfants);
    expect(destinatairesValides(donnees, exercice)).toBe(donnees);
    expect(recusParValeur(PARTAGE_VIDE(exercice), exercice.parts, 0)).toEqual([]);
    expect(relue.serie).toHaveLength(5);
  });
});
