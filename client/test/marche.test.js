// @vitest-environment node
// Le marché : catalogue des trois étals et génération des paniers (mêmes règles de montant que la boutique).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NOMS_DESSINS } from '../src/components/Dessin.jsx';
import { ETALS, IDS_ETALS, trouverEtal } from '../src/data/marche.js';
import { NOTIONS } from '../src/data/operations.js';
import { NOMBRE_ARTICLES, PLAFONDS, TOTAL_MIN, panierAddition } from '../src/logique/boutique.js';
import { MORCEAUX_MAX, expliquer } from '../src/logique/feedback.js';
import { genererEnonceMarche, genererSerieMarche, proposeMarche } from '../src/logique/marche.js';
import { hasardGraine } from '../e2e/partiesCourtes.js';

const somme = (l) => l.reduce((s, v) => s + v, 0);

describe('Catalogue des étals', () => {
  it('trois étals thématiques : fruits et légumes, boulangerie, jouets', () => {
    expect(IDS_ETALS).toEqual(['fruits', 'boulangerie', 'jouets']);
    expect(ETALS.map((e) => e.nom)).toEqual(['Fruits et légumes', 'Boulangerie', 'Jouets']);
    expect(trouverEtal('jouets').nom).toBe('Jouets');
    expect(trouverEtal('inconnu')).toBeNull();
  });

  it.each(ETALS.map((e) => [e.id, e]))('%s : au moins 6 objets illustrés (dessins locaux), prix entiers distincts d’identifiant', (_id, etal) => {
    expect(etal.objets.length).toBeGreaterThanOrEqual(6);
    expect(NOMS_DESSINS).toContain(etal.dessin);
    expect(new Set(etal.objets.map((o) => o.id)).size).toBe(etal.objets.length);
    for (const objet of etal.objets) {
      expect(NOMS_DESSINS, objet.dessin).toContain(objet.dessin);
      expect(Number.isInteger(objet.prix) && objet.prix >= 1 && objet.prix <= 50).toBe(true);
      expect(objet.nom.length).toBeGreaterThan(0);
    }
  });
});

describe('Paniers du marché', () => {
  it('proposé dans les espaces Addition (« Le marché ») et Soustraction (« Rendre la monnaie »)', () => {
    expect(proposeMarche('addition')).toBe(true);
    expect(proposeMarche('soustraction')).toBe(true);
    for (const op of ['multiplication', 'division', 'dizaines']) expect(proposeMarche(op)).toBe(false);
  });

  it.each(IDS_ETALS.flatMap((etal) => [1, 2, 3].map((n) => [etal, n])))(
    '%s niveau %i : 2 ou 3 objets distincts de l’étal, total dans les bornes du niveau (règles de la boutique)',
    (etalId, niveau) => {
      const etal = trouverEtal(etalId);
      for (let graine = 1; graine <= 300; graine += 1) {
        const e = genererEnonceMarche(etalId, niveau, hasardGraine(graine));
        expect(NOMBRE_ARTICLES[niveau]).toContain(e.articles.length);
        expect(new Set(e.articles.map((a) => a.id)).size).toBe(e.articles.length);
        for (const a of e.articles) expect(etal.objets).toContainEqual(a);
        expect(e.termes).toEqual(e.articles.map((a) => a.prix));
        expect(e.resultat).toBe(somme(e.termes));
        expect(e.resultat).toBeLessThanOrEqual(PLAFONDS[niveau]);
        expect(e.resultat).toBeGreaterThanOrEqual(TOTAL_MIN[niveau]);
        expect(e).toMatchObject({ operation: 'addition', contexte: 'marche', etal: etalId });
      }
    },
  );

  it('plafonds : 20 € au premier niveau, 100 € aux suivants', () => {
    expect(PLAFONDS).toEqual({ 1: 20, 2: 100, 3: 100 });
  });

  it('le hasard couvre plusieurs objets et les deux tailles de panier au niveau 1', () => {
    const tailles = new Set();
    const objets = new Set();
    for (let graine = 1; graine <= 200; graine += 1) {
      const e = genererEnonceMarche('fruits', 1, hasardGraine(graine));
      tailles.add(e.articles.length);
      for (const a of e.articles) objets.add(a.id);
    }
    expect([...tailles].sort()).toEqual([2, 3]);
    expect(objets.size).toBeGreaterThanOrEqual(6);
  });

  it('panierAddition (boutique) accepte un autre catalogue ; repli valable si le hasard tourne mal', () => {
    const toujoursHaut = () => 0.999999;
    const panier = panierAddition(2, toujoursHaut, trouverEtal('boulangerie').objets);
    const total = somme(panier.map((a) => a.prix));
    expect(total).toBeGreaterThanOrEqual(21);
    expect(total).toBeLessThanOrEqual(100);
  });

  it('série de 5 paniers distincts', () => {
    const serie = genererSerieMarche('jouets', 2, hasardGraine(4));
    expect(serie).toHaveLength(5);
    expect(new Set(serie.map((e) => e.enonce)).size).toBe(5);
  });

  it('étal inconnu : erreur explicite', () => {
    expect(() => genererEnonceMarche('poissonnerie', 1)).toThrow(/poissonnerie/);
  });

  it.each([1, 2, 3])('niveau %i : correction lisible (≤ MORCEAUX_MAX), question sans le résultat', (niveau) => {
    for (const etal of IDS_ETALS) {
      for (let graine = 1; graine <= 200; graine += 1) {
        const e = genererEnonceMarche(etal, niveau, hasardGraine(graine));
        const x = expliquer(e);
        expect(x.groupes.reduce((s, g) => s + g.morceaux.length, 0)).toBeLessThanOrEqual(MORCEAUX_MAX);
        expect(x.question).toBe(`${e.termes.join(' + ')} = ?`);
        expect(x.solution).toBe(`${e.termes.join(' + ')} = ${e.resultat}`);
      }
    }
  });
});

describe('Progression : notion « addition » existante, sans nouvelle notion ni copie de la règle', () => {
  it('aucune notion « marché »', () => {
    expect(NOTIONS.map((n) => n.id)).not.toContain('marche');
  });

  it.each(['src/logique/marche.js', 'src/pages/Marche.jsx', 'src/data/marche.js'])('%s : aucune règle de niveau ou de notion recopiée', (f) => {
    const code = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/etatNotion|SEUIL|bilanSerie|niveauApresSerie|acquise|bonnes\s*>=/);
  });

  it('la page enregistre par le hook commun de l’opération (useNiveauOperation)', () => {
    const code = readFileSync(new URL('../src/pages/Marche.jsx', import.meta.url), 'utf8');
    expect(code).toMatch(/useNiveauOperation\(operation\.id\)/);
    expect(code).not.toMatch(/enregistrerNiveau|localStorage/);
  });
});
