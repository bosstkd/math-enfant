// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { genererExercice, genererSerie, NIVEAUX, TAILLE_SERIE } from '../src/logique/generateur.js';

const N = 2000;
const generer = (op) => Array.from({ length: N }, () => genererExercice(op, 1));

// Générateur pseudo-aléatoire déterministe (pour des tests reproductibles).
function graine(s) {
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe("Générateur d'exercices — niveau 1", () => {
  it('addition : opérandes ≥ 0, résultat entre 0 et 20', () => {
    for (const e of generer('addition')) {
      expect(e.a).toBeGreaterThanOrEqual(0);
      expect(e.b).toBeGreaterThanOrEqual(0);
      expect(e.a + e.b).toBe(e.resultat);
      expect(e.resultat).toBeGreaterThanOrEqual(0);
      expect(e.resultat).toBeLessThanOrEqual(20);
      expect(e.enonce).toBe(`${e.a} + ${e.b} = ?`);
    }
  });

  it('soustraction : jamais de résultat négatif, nombres entre 0 et 20', () => {
    for (const e of generer('soustraction')) {
      expect(e.a).toBeLessThanOrEqual(20);
      expect(e.b).toBeGreaterThanOrEqual(0);
      expect(e.a - e.b).toBe(e.resultat);
      expect(e.resultat).toBeGreaterThanOrEqual(0);
      expect(e.resultat).toBeLessThanOrEqual(20);
    }
  });

  it('multiplication : tables de 1 à 5', () => {
    const tables = new Set();
    for (const e of generer('multiplication')) {
      expect(e.a).toBeGreaterThanOrEqual(1);
      expect(e.a).toBeLessThanOrEqual(5);
      expect(e.b).toBeGreaterThanOrEqual(1);
      expect(e.b).toBeLessThanOrEqual(10);
      expect(e.a * e.b).toBe(e.resultat);
      expect(e.enonce).toBe(`${e.a} × ${e.b} = ?`);
      tables.add(e.a);
    }
    expect([...tables].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('division : exacte (sans reste), diviseur de 1 à 5', () => {
    const diviseurs = new Set();
    for (const e of generer('division')) {
      expect(e.b).toBeGreaterThanOrEqual(1);
      expect(e.b).toBeLessThanOrEqual(5);
      expect(e.a % e.b).toBe(0);
      expect(e.a / e.b).toBe(e.resultat);
      expect(Number.isInteger(e.resultat)).toBe(true);
      expect(e.enonce).toBe(`${e.a} ÷ ${e.b} = ?`);
      diviseurs.add(e.b);
    }
    expect([...diviseurs].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it.each(Object.keys(NIVEAUX[1]))('%s : 3 propositions distinctes, ≥ 0, une seule correcte', (op) => {
    for (const e of generer(op)) {
      expect(e.propositions).toHaveLength(3);
      expect(new Set(e.propositions).size).toBe(3);
      expect(e.propositions.filter((p) => p === e.resultat)).toHaveLength(1);
      for (const p of e.propositions) {
        expect(Number.isInteger(p)).toBe(true);
        expect(p).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('la bonne réponse n’est pas toujours à la même place', () => {
    const places = new Set(generer('addition').map((e) => e.propositions.indexOf(e.resultat)));
    expect([...places].sort()).toEqual([0, 1, 2]);
  });

  it('résultat 0 : les propositions restent positives et distinctes', () => {
    const e = genererExercice('soustraction', 1, () => 0); // 0 − 0
    expect(e.resultat).toBe(0);
    expect(new Set(e.propositions).size).toBe(3);
    expect(Math.min(...e.propositions)).toBeGreaterThanOrEqual(0);
  });

  it('valeurs extrêmes du hasard : bornes respectées', () => {
    const presqueUn = () => 0.999999;
    expect(genererExercice('addition', 1, presqueUn).resultat).toBe(20);
    expect(genererExercice('multiplication', 1, presqueUn).resultat).toBe(50);
    const div = genererExercice('division', 1, presqueUn);
    expect(div.b).toBe(5);
    expect(div.a % div.b).toBe(0);
  });

  it('refuse une opération ou un niveau inconnu', () => {
    expect(() => genererExercice('racine', 1)).toThrow();
    expect(() => genererExercice('addition', 99)).toThrow();
  });
});

describe("Série d'exercices", () => {
  it.each(Object.keys(NIVEAUX[1]))('%s : 5 exercices de l’opération choisie, sans doublon', (op) => {
    const serie = genererSerie(op, 1, graine(42));
    expect(TAILLE_SERIE).toBe(5);
    expect(serie).toHaveLength(5);
    expect(serie.every((e) => e.operation === op)).toBe(true);
    expect(new Set(serie.map((e) => e.enonce)).size).toBe(5);
  });

  it('se termine même si le hasard renvoie toujours le même calcul', () => {
    expect(genererSerie('addition', 1, () => 0.5)).toHaveLength(5);
  });
});
