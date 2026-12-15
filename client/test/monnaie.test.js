// @vitest-environment node
// Rendre la monnaie (marché, espace Soustraction) : génération des achats, validation par la somme, correction.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NOMS_DESSINS } from '../src/components/Dessin.jsx';
import { IDS_ETALS, trouverEtal } from '../src/data/marche.js';
import { BILLETS, PLAFONDS, VALEURS_ARGENT } from '../src/logique/boutique.js';
import { expliquer } from '../src/logique/feedback.js';
import {
  CLIENTS,
  MONNAIE,
  exempleMonnaie,
  genererEnonceMonnaie,
  genererSerieJeuMarche,
  genererSerieMonnaie,
  jeuMarche,
  monnaieJuste,
} from '../src/logique/marche.js';
import { partieValide } from '../src/logique/parties.js';
import { hasardGraine } from '../e2e/partiesCourtes.js';

const somme = (l) => l.reduce((s, v) => s + v, 0);

describe('Situations « Rendre la monnaie »', () => {
  it('jeu de l’espace Soustraction, titre « Rendre la monnaie »', () => {
    expect(jeuMarche('soustraction')).toEqual({ jeu: 'monnaie', titre: 'Rendre la monnaie' });
    expect(jeuMarche('addition').titre).toBe('Le marché');
    expect(jeuMarche('division')).toBeNull();
  });

  it.each(IDS_ETALS.flatMap((etal) => [1, 2, 3].map((n) => [etal, n])))(
    '%s niveau %i : 1 à 3 objets distincts de l’étal, un seul billet supérieur au total, plafond du niveau',
    (etalId, niveau) => {
      const etal = trouverEtal(etalId);
      for (let graine = 1; graine <= 300; graine += 1) {
        const e = genererEnonceMonnaie(etalId, niveau, hasardGraine(graine));
        expect(e.articles.length).toBeGreaterThanOrEqual(1);
        expect(e.articles.length).toBeLessThanOrEqual(3);
        expect(new Set(e.articles.map((a) => a.id)).size).toBe(e.articles.length);
        for (const a of e.articles) expect(etal.objets).toContainEqual(a);
        expect(e.total).toBe(somme(e.articles.map((a) => a.prix)));
        expect(BILLETS).toContain(e.billet);
        expect(e.billet).toBeGreaterThan(e.total);
        expect(e.billet).toBeLessThanOrEqual(PLAFONDS[niveau]);
        expect(e.billet).toBeLessThanOrEqual(niveau === 1 ? 20 : 100);
        expect(e.resultat).toBe(e.billet - e.total);
        expect(CLIENTS).toContain(e.client);
        expect(e).toMatchObject({ operation: 'soustraction', contexte: 'marche', etal: etalId, a: e.billet, b: e.total });
      }
    },
  );

  it('le hasard couvre 1, 2 et 3 objets et les quatre billets', () => {
    const tailles = new Set();
    const billets = new Set();
    for (const n of [1, 2, 3]) {
      for (let graine = 1; graine <= 200; graine += 1) {
        const e = genererEnonceMonnaie('fruits', n, hasardGraine(graine));
        tailles.add(e.articles.length);
        billets.add(e.billet);
      }
    }
    expect([...tailles].sort()).toEqual([1, 2, 3]);
    expect([...billets].sort((a, b) => a - b)).toEqual(BILLETS);
  });

  it('billets du niveau tous ≤ plafond ; visages des clients dessinés', () => {
    for (const n of [1, 2, 3]) for (const b of MONNAIE[n].billets) expect(b).toBeLessThanOrEqual(PLAFONDS[n]);
    for (const c of CLIENTS) expect(NOMS_DESSINS).toContain(c);
  });

  it('hasard défavorable : repli exhaustif toujours valable', () => {
    for (const al of [() => 0, () => 0.999999]) {
      for (const etal of IDS_ETALS) {
        for (const n of [1, 2, 3]) {
          const e = genererEnonceMonnaie(etal, n, al);
          expect(e.billet).toBeGreaterThan(e.total);
          expect(e.total).toBeGreaterThanOrEqual(MONNAIE[n].totalMin);
        }
      }
    }
  });

  it('série de 5 situations distinctes, reprise acceptée par partieValide (opération soustraction)', () => {
    const serie = genererSerieMonnaie('boulangerie', 2, hasardGraine(5));
    expect(serie).toHaveLength(5);
    expect(new Set(serie.map((e) => e.enonce)).size).toBe(5);
    expect(genererSerieJeuMarche('soustraction', 'boulangerie', 2, hasardGraine(5))).toEqual(serie);
    expect(partieValide({ niveau: 2, serie, index: 0, premiers: [], brouillon: [5] }, { operation: 'soustraction', niveau: 2 })).not.toBeNull();
    expect(() => genererSerieJeuMarche('division', 'fruits', 1)).toThrow(/division/);
    expect(() => genererEnonceMonnaie('poissonnerie', 1)).toThrow(/poissonnerie/);
  });
});

describe('Validation par la somme rendue', () => {
  const exercice = { billet: 20, total: 13, resultat: 7 };

  it('toute combinaison de la bonne somme est juste', () => {
    for (const valeurs of [[5, 2], [2, 5], [5, 1, 1], [2, 2, 2, 1], [1, 1, 1, 1, 1, 1, 1], [2, 2, 1, 1, 1]]) {
      expect(monnaieJuste(valeurs, exercice), valeurs.join('+')).toBe(true);
    }
  });

  it('autre somme ou valeur inconnue : à revoir', () => {
    for (const valeurs of [[], [5], [5, 5], [10], [20], [7], ['7']]) expect(monnaieJuste(valeurs, exercice)).toBe(false);
    expect(monnaieJuste(null, exercice)).toBe(false);
  });

  it('exemple de combinaison juste : somme exacte, pièces et billets de la boutique, le moins possible', () => {
    for (let m = 1; m <= 99; m += 1) {
      const ex = exempleMonnaie(m);
      expect(somme(ex)).toBe(m);
      for (const v of ex) expect(VALEURS_ARGENT).toContain(v);
      expect(monnaieJuste(ex, { resultat: m })).toBe(true);
    }
    expect(exempleMonnaie(7)).toEqual([5, 2]);
    expect(exempleMonnaie(38)).toEqual([20, 10, 5, 2, 1]);
  });
});

describe('Correction de la monnaie rendue', () => {
  it.each([1, 2, 3])('niveau %i : indice et question sans la monnaie, solution complète, sans scène de retenue', (niveau) => {
    for (const etal of IDS_ETALS) {
      for (let graine = 1; graine <= 100; graine += 1) {
        const e = genererEnonceMonnaie(etal, niveau, hasardGraine(graine));
        const x = expliquer(e);
        expect(x.monnaie).toBe(true);
        expect(x.retenue).toBeUndefined();
        expect(x.question).toBe(`${e.billet} − ${e.total} = ?`);
        expect(x.solution).toBe(`${e.billet} − ${e.total} = ${e.resultat}`);
        expect(x.phrase).toContain(`tu rends ${e.resultat} €`);
        expect(x.indice).toBe(`Pars de ${e.total} € et compte jusqu’à ${e.billet} € !`);
      }
    }
  });

  it('les autres jeux gardent leur explication (aucun indicateur « monnaie »)', () => {
    expect(expliquer({ operation: 'soustraction', a: 20, b: 13, resultat: 7 }).monnaie).toBeUndefined();
    expect(expliquer({ operation: 'soustraction', contexte: 'boutique', a: 20, b: 13, resultat: 7 }).monnaie).toBeUndefined();
  });

  it('aucune règle de niveau ou de notion recopiée dans le jeu', () => {
    const code = readFileSync(new URL('../src/logique/marche.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/etatNotion|SEUIL|bilanSerie|niveauApresSerie|acquise|bonnes\s*>=/);
  });
});
