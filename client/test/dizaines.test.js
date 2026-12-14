// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NOTIONS } from '../src/data/operations.js';
import {
  BORNES_DIZAINES,
  MAX_PAR_SORTE,
  MODES_DIZAINES,
  PLATEAU_VIDE,
  bornesDizaines,
  decomposer,
  genererEnonceDizaines,
  genererSerieDizaines,
  modeDizainesValide,
  poser,
  propositionsDizaines,
  proposeDizaines,
  retirer,
  valeurAssemblage,
} from '../src/logique/dizaines.js';
import { expliquer } from '../src/logique/feedback.js';
import { etatNotion } from '../src/logique/progression.js';
import { estNegatif } from './motsNegatifs.js';

// Hasard déterministe (générateur congruentiel) pour parcourir beaucoup de tirages reproductibles.
function hasard(graine = 7) {
  let x = graine;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

describe('Générateur « Dizaines et unités »', () => {
  it('bornes par niveau : 10–50 au niveau 1, 10–99 ensuite', () => {
    expect(BORNES_DIZAINES).toEqual({ 1: [10, 50], 2: [10, 99], 3: [10, 99] });
    expect(bornesDizaines('x')).toEqual([10, 50]); // niveau illisible → niveau 1
  });

  it.each([1, 2, 3])('niveau %i : les nombres générés restent dans les bornes, pour chaque mode', (niveau) => {
    const [min, max] = bornesDizaines(niveau);
    const aleatoire = hasard(niveau);
    const vus = new Set();
    for (const mode of MODES_DIZAINES) {
      for (let i = 0; i < 400; i += 1) {
        const e = genererEnonceDizaines(mode, niveau, aleatoire);
        expect(e.nombre).toBeGreaterThanOrEqual(min);
        expect(e.nombre).toBeLessThanOrEqual(max);
        expect(e).toMatchObject({ operation: 'dizaines', mode, resultat: e.nombre, ...decomposer(e.nombre) });
        expect(e.dizaines).toBeLessThanOrEqual(MAX_PAR_SORTE);
        vus.add(e.nombre);
        if (mode === 'lire') {
          expect(e.propositions).toHaveLength(3);
          expect(new Set(e.propositions).size).toBe(3);
          expect(e.propositions.filter((p) => p === e.nombre)).toHaveLength(1);
          for (const p of e.propositions) {
            expect(p).toBeGreaterThanOrEqual(min);
            expect(p).toBeLessThanOrEqual(max);
          }
        } else {
          expect(e.propositions).toBeUndefined();
        }
      }
    }
    // les bornes sont atteintes
    expect(vus.has(min) && vus.has(max)).toBe(true);
  });

  it('hasard extrême (0 et presque 1) : bornes respectées', () => {
    expect(genererEnonceDizaines('composer', 1, () => 0).nombre).toBe(10);
    expect(genererEnonceDizaines('composer', 1, () => 0.999999).nombre).toBe(50);
    expect(genererEnonceDizaines('composer', 2, () => 0.999999).nombre).toBe(99);
  });

  it('propositions : toujours 3 nombres distincts dans les bornes, même aux extrémités', () => {
    for (const niveau of [1, 2]) {
      const [min, max] = bornesDizaines(niveau);
      for (let n = min; n <= max; n += 1) {
        const p = propositionsDizaines(n, niveau, hasard(n));
        expect(new Set(p).size).toBe(3);
        expect(p).toContain(n);
        for (const v of p) expect(v >= min && v <= max).toBe(true);
      }
    }
  });

  it('série de 5 énoncés d’un même mode, sans nombre répété', () => {
    const serie = genererSerieDizaines('lire', 1, hasard(3));
    expect(serie).toHaveLength(5);
    expect(new Set(serie.map((e) => e.nombre)).size).toBe(5);
    expect(serie.every((e) => e.mode === 'lire')).toBe(true);
    expect(() => genererEnonceDizaines('multiplier', 1)).toThrow();
  });
});

describe('Plateau : barres et cubes', () => {
  it('poser puis retirer ; jamais plus de 9 barres ni 9 cubes, jamais moins de 0', () => {
    let p = PLATEAU_VIDE;
    for (let i = 0; i < 12; i += 1) p = poser(poser(p, 'dizaines'), 'unites');
    expect(p).toEqual({ dizaines: 9, unites: 9 });
    expect(valeurAssemblage(p)).toBe(99);
    p = retirer(p, 'dizaines');
    expect(valeurAssemblage(p)).toBe(89);
    expect(retirer(PLATEAU_VIDE, 'unites')).toEqual(PLATEAU_VIDE);
  });

  it('chaque nombre de 10 à 99 se construit avec au plus 9 barres et 9 cubes', () => {
    for (let n = 10; n <= 99; n += 1) {
      const d = decomposer(n);
      expect(d.dizaines).toBeLessThanOrEqual(MAX_PAR_SORTE);
      expect(d.unites).toBeLessThanOrEqual(MAX_PAR_SORTE);
      expect(valeurAssemblage(d)).toBe(n);
    }
  });
});

describe('Notion « Dizaines et unités »', () => {
  it('est déclarée dans les notions de progression', () => {
    expect(NOTIONS.map((n) => n.id)).toEqual(['addition', 'soustraction', 'multiplication', 'division', 'dizaines']);
  });

  it('carte proposée dès que l’addition ou la soustraction est active', () => {
    expect(proposeDizaines(['addition'])).toBe(true);
    expect(proposeDizaines(['soustraction', 'division'])).toBe(true);
    expect(proposeDizaines(['multiplication', 'division'])).toBe(false);
    expect(proposeDizaines([])).toBe(false);
  });
});

describe('Correction « Dizaines et unités »', () => {
  it('solution = bon assemblage ; indice et question sans la décomposition ; aucun mot négatif', () => {
    for (const mode of MODES_DIZAINES) {
      for (let n = 10; n <= 99; n += 1) {
        const { dizaines, unites } = decomposer(n);
        const x = expliquer({ operation: 'dizaines', mode, nombre: n, dizaines, unites, resultat: n });
        expect(x.assemblage).toEqual({ dizaines, unites });
        expect(x.solution).toContain(`${dizaines} dizaine`);
        expect(x.solution).toContain(`${unites} unité`);
        expect(x.phrase).toContain(String(n));
        // l'indice est le même quel que soit le nombre : il ne donne jamais la réponse
        expect(x.indice).toBe(expliquer({ operation: 'dizaines', mode, nombre: 23, dizaines: 2, unites: 3, resultat: 23 }).indice);
        expect(x.question).not.toContain(`${dizaines} dizaine`);
        for (const t of [x.phrase, x.indice, x.question, x.solution]) expect(estNegatif(t), t).toBe(false);
      }
    }
    expect(expliquer({ operation: 'dizaines', mode: 'lire', nombre: 40, dizaines: 4, unites: 0, resultat: 40 }).phrase).toBe(
      '4 barres de dix, ça fait 40.',
    );
    expect(expliquer({ operation: 'dizaines', mode: 'lire', nombre: 11, dizaines: 1, unites: 1, resultat: 11 }).phrase).toBe(
      '1 barre de dix et 1 cube, ça fait 11.',
    );
  });

  it('règle acquise / à revoir identique aux opérations (dernière série ≥ 4 sur 5)', () => {
    expect(etatNotion(null)).toBe('a-decouvrir');
    expect(etatNotion({ niveau: 1, bonnes: 4 })).toBe('acquise');
    expect(etatNotion({ niveau: 2, bonnes: 5 })).toBe('acquise');
    expect(etatNotion({ niveau: 1, bonnes: 3 })).toBe('a-revoir');
  });
});

describe('Mode retenu du jeu', () => {
  it('modeDizainesValide : un mode connu est gardé, sinon « Composer »', () => {
    for (const m of MODES_DIZAINES) expect(modeDizainesValide(m)).toBe(m);
    for (const v of [null, undefined, '', 'inconnu', 3]) expect(modeDizainesValide(v)).toBe('composer');
  });
});
