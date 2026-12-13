// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  OBJET_ARGENT,
  ARTICLES,
  BILLETS,
  PIECES,
  PARTS_MAX,
  PLAFONDS,
  QUANTITES,
  SOMMES_PAYEES,
  VALEURS_ARGENT,
  genererEnonceBoutique,
  genererSerieBoutique,
  plafond,
  proposeBoutique,
  totalPlateau,
} from '../src/logique/boutique.js';
import { MORCEAUX_MAX, expliquer } from '../src/logique/feedback.js';
import { DESSINS } from '../src/components/Dessin.jsx';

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
      expect(DESSINS[a.dessin], a.dessin).toBeTypeOf('function');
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

  it('proposée pour les quatre opérations', () => {
    expect(['addition', 'soustraction', 'multiplication', 'division', 'modulo'].map(proposeBoutique)).toEqual([true, true, true, true, false]);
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

  it(`multiplication : N fois le même article (niveau ${niveau} : ${QUANTITES[niveau].join(' à ')}), total ≤ ${max} €`, () => {
    const [qMin, qMax] = QUANTITES[niveau];
    for (const e of enonces('multiplication', niveau)) {
      const [article] = e.articles;
      expect(new Set(e.articles.map((a) => a.id))).toEqual(new Set([article.id]));
      expect(e.a).toBe(e.articles.length);
      expect(e.a).toBeGreaterThanOrEqual(qMin);
      expect(e.a).toBeLessThanOrEqual(qMax);
      expect(e.b).toBe(article.prix);
      expect(e.resultat).toBe(e.a * e.b);
      expect(e.resultat).toBeLessThanOrEqual(max);
      if (niveau > 1) expect(e.resultat).toBeGreaterThan(20);
      expect(e.contexte).toBe('boutique');
    }
  });

  it(`division : 1 000 énoncés tous exacts (reste nul), somme à partager ≤ ${max}, 2 à 5 enfants`, () => {
    const al = graine(niveau * 7919);
    for (let i = 0; i < 1000; i += 1) {
      const e = genererEnonceBoutique('division', niveau, al);
      expect(e.a % e.b).toBe(0);
      expect(e.a).toBe(e.b * e.resultat);
      expect(e.a).toBeLessThanOrEqual(max);
      expect(e.b).toBe(e.enfants);
      expect(e.enfants).toBeGreaterThanOrEqual(2);
      expect(e.enfants).toBeLessThanOrEqual(5);
      expect(e.resultat).toBeGreaterThanOrEqual(2);
      // Les parts distribuées au toucher : même valeur, total exact, au plus PARTS_MAX, partageables sans reste.
      expect(e.parts.reduce((s, v) => s + v, 0)).toBe(e.a);
      expect(new Set(e.parts).size).toBe(1);
      expect(e.parts.length).toBeLessThanOrEqual(PARTS_MAX);
      expect(e.parts.length % e.enfants).toBe(0);
      expect(VALEURS_ARGENT).toContain(e.parts[0]);
      // 3 réponses distinctes ≥ 0, dont la bonne.
      expect(e.propositions).toHaveLength(3);
      expect(new Set(e.propositions).size).toBe(3);
      expect(e.propositions).toContain(e.resultat);
      for (const p of e.propositions) expect(p).toBeGreaterThanOrEqual(0);
      if (e.nature === 'articles') {
        expect(niveau).toBe(1);
        expect(e.parts[0]).toBe(1);
        expect(e.unite).toBe('');
        expect(e.objet).toBe(e.article.dessin);
      } else {
        expect(e.nature).toBe('argent');
        expect(e.unite).toBe('€');
      }
      if (niveau > 1) expect(e.a).toBeGreaterThan(20);
    }
  });

  it('correction : explication lisible (≤ 24 éléments) et indice sans le résultat', () => {
    for (const op of ['addition', 'soustraction']) {
      for (const e of enonces(op, niveau).slice(0, 300)) {
        const x = expliquer(e);
        const morceaux = x.groupes.reduce((s, g) => s + g.morceaux.length, 0);
        expect(morceaux).toBeLessThanOrEqual(MORCEAUX_MAX);
        expect(x.objet).toBe(OBJET_ARGENT);
        expect(x.solution).toBe(`${e.termes ? e.termes.join(' + ') : `${e.a} − ${e.b}`} = ${e.resultat}`);
        expect(x.question).toBe(x.solution.replace(/\d+$/, '?'));
        expect(x.phrase).toContain(String(e.resultat));
        // L'indice ne contient que les nombres de l'énoncé (jamais le résultat calculé).
        const nombres = e.termes ?? [e.a, e.b];
        for (const n of (x.indice.match(/\d+/g) ?? []).map(Number)) expect(nombres).toContain(n);
        expect(x.indice.length).toBeLessThanOrEqual(60);
      }
    }
  });

  it('correction multiplication : addition répétée du prix ; division : parts égales', () => {
    for (const e of enonces('multiplication', niveau).slice(0, 300)) {
      const x = expliquer(e);
      expect(x.groupes.reduce((s, g) => s + g.morceaux.length, 0)).toBeLessThanOrEqual(MORCEAUX_MAX);
      expect(x.groupes).toHaveLength(e.a);
      expect(x.objet).toBe(OBJET_ARGENT);
      expect(x.phrase).toBe(`${Array(e.a).fill(e.b).join(' + ')} = ${e.resultat} €.`);
      expect(x.question).toBe(`${e.a} × ${e.b} = ?`);
      expect(x.solution).toBe(`${e.a} × ${e.b} = ${e.resultat}`);
      expect(x.indice).toBe(`Ajoute ${e.b} € ${e.a} fois !`);
    }
    for (const e of enonces('division', niveau).slice(0, 300)) {
      const x = expliquer(e);
      const u = e.unite ? ' €' : '';
      expect(x.groupes.reduce((s, g) => s + g.morceaux.length, 0)).toBeLessThanOrEqual(MORCEAUX_MAX);
      expect(x.groupes).toHaveLength(e.enfants);
      for (const g of x.groupes) expect(g.nombre).toBe(e.resultat);
      expect(x.objet).toBe(e.objet);
      expect(x.phrase).toBe(`On partage ${e.a}${u} entre ${e.b} enfants : ${e.resultat}${u} chacun.`);
      expect(x.question).toBe(`${e.a} ÷ ${e.b} = ?`);
      expect(x.solution).toBe(`${e.a} ÷ ${e.b} = ${e.resultat}`);
      for (const n of (x.indice.match(/\d+/g) ?? []).map(Number)) expect([e.a, e.b]).toContain(n);
      expect(x.indice).toMatch(/parts égales/);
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

  it('série de 5 énoncés distincts (multiplication, division, à chaque niveau)', () => {
    for (const op of ['multiplication', 'division']) {
      for (const niveau of [1, 2, 3]) {
        const serie = genererSerieBoutique(op, niveau, graine(niveau + 11));
        expect(serie).toHaveLength(5);
        expect(new Set(serie.map((e) => e.enonce)).size).toBe(5);
      }
    }
  });

  it('opération sans boutique : erreur explicite', () => {
    expect(() => genererEnonceBoutique('modulo', 1)).toThrow(/modulo/);
  });
});
