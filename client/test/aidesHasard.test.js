// @vitest-environment node
// Aides de tirage communes (logique/hasard.js) : écrites une seule fois, partagées par la boutique, le marché
// et le panier (aucune recopie de `entier`, `choisir`, `tirer`, du repli exhaustif ni de la série sans doublon).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { achatPremier, choisir, entier, serieSansDoublon, somme, tirer } from '../src/logique/hasard.js';

const suite = (valeurs) => {
  let i = 0;
  return () => valeurs[i++ % valeurs.length];
};

describe('Aides de tirage au hasard', () => {
  it('entier : bornes comprises, même pour un hasard très proche de 1', () => {
    expect(entier(3, 7, () => 0)).toBe(3);
    expect(entier(3, 7, () => 0.9999999)).toBe(7);
    expect(entier(3, 7, () => 1)).toBe(7);
    expect(entier(5, 5, () => 0.5)).toBe(5);
  });

  it('choisir : un élément de la liste', () => {
    expect(choisir(['a', 'b', 'c'], () => 0)).toBe('a');
    expect(choisir(['a', 'b', 'c'], () => 0.99)).toBe('c');
  });

  it('tirer : éléments distincts, au plus la taille de la liste', () => {
    const tirage = tirer([1, 2, 3, 4], 3, suite([0.9, 0, 0.5]));
    expect(tirage).toEqual([4, 1, 3]);
    expect(tirer([1, 2], 5, Math.random).sort()).toEqual([1, 2]);
  });

  it('achatPremier : première combinaison dont le total est dans les bornes, sinon null', () => {
    const liste = [1, 2, 5, 10].map((prix) => ({ prix }));
    expect(achatPremier(liste, 2, 11, 12).map((a) => a.prix)).toEqual([1, 10]);
    expect(achatPremier(liste, 3, 16, 17).map((a) => a.prix)).toEqual([1, 5, 10]);
    expect(achatPremier(liste, 2, 50, 60)).toBeNull();
    expect(somme([1, 2, 3])).toBe(6);
  });

  it('serieSansDoublon : évite les doublons quand c’est possible, sinon complète quand même', () => {
    let n = 0;
    expect(serieSansDoublon(() => ({ enonce: String(n++ % 3) }), 3).map((e) => e.enonce)).toEqual(['0', '1', '2']);
    expect(serieSansDoublon(() => ({ enonce: 'seul' }), 5)).toHaveLength(5);
  });

  it.each(['boutique', 'marche', 'panier'])('logique/%s.js importe les aides au lieu de les recopier', (nom) => {
    const source = readFileSync(new URL(`../src/logique/${nom}.js`, import.meta.url), 'utf8');
    expect(source).toMatch(/from '\.\/hasard\.js'/);
    for (const aide of ['entier', 'choisir', 'tirer', 'somme', 'serieSansDoublon', 'achatPremier', 'panierValablePremier']) {
      expect(source, `${nom}.js redéclare ${aide}`).not.toMatch(new RegExp(`(?:const|function)\\s+${aide}\\b`));
    }
  });
});
