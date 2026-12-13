// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ARTICLES,
  BILLETS,
  PIECES,
  PLAFONDS,
  SOMMES_PAYEES,
  genererEnonceBoutique,
  genererSerieBoutique,
  plafond,
  proposeBoutique,
  totalPlateau,
} from '../src/logique/boutique.js';
import { MORCEAUX_MAX, expliquer } from '../src/logique/feedback.js';

const N = 2000;

function graine(s) {
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const enonces = (operation, niveau) => {
  const al = graine(niveau * 97 + operation.length);
  return Array.from({ length: N }, () => genererEnonceBoutique(operation, niveau, al));
};

describe('Petite boutique — catalogue et argent', () => {
  it('au moins 10 articles illustrés, prix en euros entiers sans centimes', () => {
    expect(ARTICLES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(ARTICLES.map((a) => a.id)).size).toBe(ARTICLES.length);
    for (const a of ARTICLES) {
      expect(a.nom.length).toBeGreaterThan(0);
      expect(a.nom.split(' ')).toHaveLength(1);
      expect(a.illustration).toMatch(/\p{Extended_Pictographic}/u);
      expect(Number.isInteger(a.prix)).toBe(true);
      expect(a.prix).toBeGreaterThan(0);
      expect(a.prix).toBeLessThanOrEqual(100);
    }
  });

  it('pièces de 1 et 2 €, billets de 5 à 50 € ; total du plateau', () => {
    expect(PIECES).toEqual([1, 2]);
    expect(BILLETS).toEqual([5, 10, 20, 50]);
    expect(totalPlateau([])).toBe(0);
    expect(totalPlateau([1, 2, 5, 10, 20, 50])).toBe(88);
  });

  it('proposée seulement pour l’addition et la soustraction', () => {
    expect(['addition', 'soustraction', 'multiplication', 'division'].map(proposeBoutique)).toEqual([true, true, false, false]);
  });

  it('plafonds : 20 € au niveau 1, 100 € au-delà ; sommes payées sous le plafond', () => {
    expect(PLAFONDS).toEqual({ 1: 20, 2: 100, 3: 100 });
    expect(plafond('x')).toBe(20);
    for (const n of [1, 2, 3]) for (const s of SOMMES_PAYEES[n]) expect(s).toBeLessThanOrEqual(PLAFONDS[n]);
  });
});

describe.each([1, 2, 3])('Petite boutique — niveau %i', (niveau) => {
  const max = PLAFONDS[niveau];

  it(`addition : 2 ou 3 articles distincts, prix et total ≤ ${max} €`, () => {
    for (const e of enonces('addition', niveau)) {
      expect(e.articles.length === 2 || e.articles.length === 3).toBe(true);
      expect(new Set(e.articles.map((a) => a.id)).size).toBe(e.articles.length);
      for (const a of e.articles) expect(a.prix).toBeLessThanOrEqual(max);
      expect(e.termes).toEqual(e.articles.map((a) => a.prix));
      expect(e.resultat).toBe(e.termes.reduce((s, p) => s + p, 0));
      expect(Number.isInteger(e.resultat)).toBe(true);
      expect(e.resultat).toBeLessThanOrEqual(max);
    }
  });

  it(`soustraction : somme payée ≥ prix, montants ≤ ${max} €, monnaie jamais négative`, () => {
    for (const e of enonces('soustraction', niveau)) {
      const [article] = e.articles;
      expect(e.articles).toHaveLength(1);
      expect(e.paye).toBeGreaterThanOrEqual(article.prix);
      expect(e.paye).toBeLessThanOrEqual(max);
      expect(article.prix).toBeLessThanOrEqual(max);
      expect(e.resultat).toBe(e.paye - article.prix);
      expect(e.resultat).toBeGreaterThanOrEqual(0);
      expect([e.a, e.b]).toEqual([e.paye, article.prix]);
    }
  });

  it('correction : explication lisible (≤ 24 éléments) et indice sans le résultat', () => {
    for (const op of ['addition', 'soustraction']) {
      for (const e of enonces(op, niveau).slice(0, 300)) {
        const x = expliquer(e);
        const morceaux = x.groupes.reduce((s, g) => s + g.morceaux.length, 0);
        expect(morceaux).toBeLessThanOrEqual(MORCEAUX_MAX);
        expect(x.objet).toBe('🪙');
        expect(x.solution).toBe(`${e.termes ? e.termes.join(' + ') : `${e.a} − ${e.b}`} = ${e.resultat}`);
        expect(x.question).toBe(x.solution.replace(/\d+$/, '?'));
        expect(x.phrase).toContain(String(e.resultat));
        // L'indice ne contient que les nombres de l'énoncé (jamais le résultat calculé).
        const nombres = e.termes ?? [e.a, e.b];
        for (const n of x.indice.match(/\d+/g).map(Number)) expect(nombres).toContain(n);
        expect(x.indice.length).toBeLessThanOrEqual(60);
      }
    }
  });
});

describe('Petite boutique — séries', () => {
  it('niveaux 2 et 3 plus difficiles que le niveau 1 (montants au-delà de 20 €)', () => {
    for (const e of enonces('addition', 2)) expect(e.resultat).toBeGreaterThan(20);
    for (const e of enonces('addition', 3)) expect(e.articles).toHaveLength(3);
    for (const e of enonces('soustraction', 3)) expect(e.paye).toBeGreaterThan(20);
  });

  it('série de 5 énoncés distincts', () => {
    for (const op of ['addition', 'soustraction']) {
      const serie = genererSerieBoutique(op, 1, graine(3));
      expect(serie).toHaveLength(5);
      expect(new Set(serie.map((e) => e.enonce)).size).toBe(5);
    }
  });

  it('opération sans boutique : erreur explicite', () => {
    expect(() => genererEnonceBoutique('division', 1)).toThrow(/division/);
  });
});
