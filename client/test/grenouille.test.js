// @vitest-environment node
// « La grenouille qui saute » (logique pure) : énoncés par niveau (ligne 0–10, 0–20, jusqu'à 100 avec bonds de 10
// puis sauts de 1), fenêtre d'au plus 21 graduations, sauts successifs, vérification de la réponse, explication.
import { describe, expect, it } from 'vitest';
import { expliquer } from '../src/logique/feedback.js';
import {
  ARRIVEE_CACHEE,
  BOND,
  GRADUATIONS_MAX,
  JEUX_GRENOUILLE,
  NIVEAUX_GRENOUILLE,
  arriveeJuste,
  clePartieGrenouille,
  consigneGrenouille,
  decouper,
  etapesSauts,
  etiquetteGraduation,
  fenetreLigne,
  genererEnonceGrenouille,
  genererSerieGrenouille,
  graduations,
  marqueGraduation,
  proposeGrenouille,
  reponseGrenouille,
  texteSauts,
} from '../src/logique/grenouille.js';
import { partieValide } from '../src/logique/parties.js';

// Hasard reproductible (graine).
function hasard(graine = 7) {
  let x = graine;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

const TIRAGES = 1000;
const OPERATIONS = ['addition', 'soustraction'];

describe('Jeu proposé', () => {
  it('dans les espaces Addition et Soustraction seulement', () => {
    expect(Object.keys(JEUX_GRENOUILLE)).toEqual(OPERATIONS);
    expect(proposeGrenouille('addition')).toBe(true);
    expect(proposeGrenouille('soustraction')).toBe(true);
    expect(proposeGrenouille('multiplication')).toBe(false);
    expect(proposeGrenouille('division')).toBe(false);
    expect(proposeGrenouille('dizaines')).toBe(false);
    expect(clePartieGrenouille('addition')).toBe('grenouille-addition');
    expect(clePartieGrenouille('soustraction')).toBe('grenouille-soustraction');
    expect(() => genererEnonceGrenouille('division', 1)).toThrow();
  });
});

describe('Énoncés par niveau', () => {
  it.each(OPERATIONS.flatMap((op) => [1, 2, 3].map((n) => [op, n])))('%s niveau %i : bornes de la ligne, calcul juste, fenêtre ≤ 21', (op, niveau) => {
    const al = hasard(niveau * 13 + op.length);
    const regle = NIVEAUX_GRENOUILLE[niveau];
    for (let i = 0; i < TIRAGES; i += 1) {
      const e = genererEnonceGrenouille(op, niveau, al);
      const [min, max] = regle.ligne;
      expect(e.operation).toBe(op);
      expect(e.contexte).toBe('grenouille');
      expect(e.a).toBe(e.depart);
      expect(e.b).toBe(e.deplacement);
      expect(e.resultat).toBe(op === 'addition' ? e.depart + e.deplacement : e.depart - e.deplacement);
      for (const v of [e.depart, e.resultat]) {
        expect(v).toBeGreaterThanOrEqual(min);
        expect(v).toBeLessThanOrEqual(max);
      }
      expect(e.deplacement).toBeGreaterThanOrEqual(regle.deplacement[0]);
      expect(e.deplacement).toBeLessThanOrEqual(regle.deplacement[1]);
      expect(e.bonds * BOND + e.sauts).toBe(e.deplacement);
      // Fenêtre : au plus 21 graduations, dans la ligne, départ et arrivée visibles.
      const [debut, fin] = e.fenetre;
      expect(fin - debut + 1).toBeLessThanOrEqual(GRADUATIONS_MAX);
      expect(debut).toBeGreaterThanOrEqual(min);
      expect(fin).toBeLessThanOrEqual(max);
      for (const v of [e.depart, e.resultat]) {
        expect(v).toBeGreaterThanOrEqual(debut);
        expect(v).toBeLessThanOrEqual(fin);
      }
    }
  });

  it('niveau 1 : ligne de 0 à 10, sauts de 1 ; niveau 2 : ligne de 0 à 20, sauts de 1', () => {
    for (const op of OPERATIONS) {
      const al = hasard(3);
      for (let i = 0; i < 200; i += 1) {
        const un = genererEnonceGrenouille(op, 1, al);
        expect(un.fenetre).toEqual([0, 10]);
        expect(un.bonds).toBe(0);
        const deux = genererEnonceGrenouille(op, 2, al);
        expect(deux.fenetre).toEqual([0, 20]);
        expect(deux.bonds).toBe(0);
      }
    }
  });

  it('niveau 3 : jusqu’à 100, bonds de 10 puis sauts de 1, fenêtre de 21 graduations', () => {
    const al = hasard(11);
    let max = 0;
    for (let i = 0; i < TIRAGES; i += 1) {
      const e = genererEnonceGrenouille(i % 2 ? 'addition' : 'soustraction', 3, al);
      expect(e.bonds).toBeGreaterThanOrEqual(1);
      expect(e.fenetre[1] - e.fenetre[0] + 1).toBe(GRADUATIONS_MAX);
      max = Math.max(max, e.depart, e.resultat);
    }
    expect(max).toBe(100);
  });

  it('fenêtre placée au hasard : l’arrivée n’est pas toujours au bord', () => {
    const bords = new Set();
    const al = hasard(5);
    for (let i = 0; i < 200; i += 1) {
      const e = genererEnonceGrenouille('addition', 3, al);
      bords.add(e.resultat === e.fenetre[1]);
    }
    expect(bords).toEqual(new Set([true, false]));
    expect(fenetreLigne([0, 10], 3, 7)).toEqual([0, 10]);
    expect(fenetreLigne([0, 100], 90, 100, () => 0.99)).toEqual([80, 100]);
    expect(fenetreLigne([0, 100], 15, 2, () => 0)).toEqual([0, 20]);
  });

  it('série de 5 énoncés distincts, acceptée comme partie de l’opération', () => {
    for (const op of OPERATIONS) {
      const serie = genererSerieGrenouille(op, 2, hasard(9));
      expect(serie).toHaveLength(5);
      expect(new Set(serie.map((e) => e.enonce)).size).toBe(5);
      const partie = { niveau: 2, serie, index: 1, premiers: [true], brouillon: null };
      expect(partieValide(partie, { operation: op, niveau: 2 })).not.toBeNull();
      expect(partieValide(partie, { operation: op === 'addition' ? 'soustraction' : 'addition', niveau: 2 })).toBeNull();
    }
  });

  it('énoncé court : « La grenouille est sur 7. Elle fait 5 sauts en avant. »', () => {
    const e = { depart: 7, sens: 1, bonds: 0, sauts: 5 };
    expect(consigneGrenouille(e)).toEqual({ depart: 'La grenouille est sur 7.', sauts: 'Elle fait 5 sauts en avant.' });
    expect(consigneGrenouille({ depart: 47, sens: -1, bonds: 1, sauts: 3 }).sauts).toBe('Elle fait 1 bond de 10 et 3 sauts en arrière.');
    expect(texteSauts({ bonds: 2, sauts: 0 })).toBe('2 bonds de 10');
    expect(texteSauts({ bonds: 0, sauts: 1 })).toBe('1 saut');
    expect(decouper(17, true)).toEqual({ bonds: 1, sauts: 7 });
    expect(decouper(17, false)).toEqual({ bonds: 0, sauts: 17 });
  });
});

describe('Sauts et vérification', () => {
  it('addition : vers la droite ; soustraction : vers la gauche ; bonds de 10 d’abord, puis sauts de 1', () => {
    expect(etapesSauts({ depart: 7, sens: 1, bonds: 0, sauts: 3 })).toEqual([8, 9, 10]);
    expect(etapesSauts({ depart: 9, sens: -1, bonds: 0, sauts: 4 })).toEqual([8, 7, 6, 5]);
    expect(etapesSauts({ depart: 47, sens: 1, bonds: 1, sauts: 3 })).toEqual([57, 58, 59, 60]);
    expect(etapesSauts({ depart: 63, sens: -1, bonds: 2, sauts: 0 })).toEqual([53, 43]);
  });

  it('la dernière position des sauts est toujours le résultat (tous niveaux)', () => {
    const al = hasard(21);
    for (const op of OPERATIONS) {
      for (const niveau of [1, 2, 3]) {
        for (let i = 0; i < 300; i += 1) {
          const e = genererEnonceGrenouille(op, niveau, al);
          const etapes = etapesSauts(e);
          expect(etapes).toHaveLength(e.bonds + e.sauts);
          expect(etapes.at(-1)).toBe(e.resultat);
          for (const p of etapes) {
            expect(p).toBeGreaterThanOrEqual(e.fenetre[0]);
            expect(p).toBeLessThanOrEqual(e.fenetre[1]);
          }
        }
      }
    }
  });

  it('réponse = graduation touchée de la fenêtre ; juste seulement sur l’arrivée', () => {
    const e = genererEnonceGrenouille('addition', 1, hasard(2));
    expect(graduations(e.fenetre)).toHaveLength(11);
    expect(reponseGrenouille(e, e.resultat)).toBe(e.resultat);
    expect(arriveeJuste(e, e.resultat)).toBe(true);
    expect(arriveeJuste(e, e.depart)).toBe(false);
    expect(reponseGrenouille(e, 11)).toBeNull();
    expect(reponseGrenouille(e, -1)).toBeNull();
    expect(reponseGrenouille(e, '3')).toBeNull();
  });
});

describe('Correction expliquée', () => {
  it('indice et question sans le résultat ; phrase et solution avec ; aucune scène de retenue', () => {
    const al = hasard(4);
    for (const op of OPERATIONS) {
      for (const niveau of [1, 2, 3]) {
        for (let i = 0; i < 100; i += 1) {
          const e = genererEnonceGrenouille(op, niveau, al);
          const x = expliquer(e);
          expect(x.grenouille).toBe(true);
          expect(x.retenue).toBeUndefined();
          expect(x.indice).toContain(String(e.depart));
          expect(x.indice).toContain(op === 'addition' ? 'droite' : 'gauche');
          const nombres = (t) => (t.match(/\d+/g) ?? []).map(Number);
          if (e.resultat !== e.depart && e.resultat !== BOND && !nombres(texteSauts(e)).includes(e.resultat)) {
            expect(nombres(x.indice)).not.toContain(e.resultat);
          }
          expect(x.question).toBe(`${e.a} ${op === 'addition' ? '+' : '−'} ${e.b} = ?`);
          expect(x.solution).toBe(`${e.a} ${op === 'addition' ? '+' : '−'} ${e.b} = ${e.resultat}`);
          expect(x.phrase).toContain(`arrive sur ${e.resultat}`);
        }
      }
    }
  });
});

describe('Correction : texte et marque des graduations (story #243)', () => {
  const choix = { choisie: 9, depart: 4, resultat: 7 };
  it('indice : arrivée « ? », nombres du départ et de la réponse seulement, aucune marque « juste »', () => {
    const indice = { ...choix, solution: false };
    expect(etiquetteGraduation(7, indice)).toBe(ARRIVEE_CACHEE);
    expect(etiquetteGraduation(4, indice)).toBe('4');
    expect(etiquetteGraduation(9, indice)).toBe('9');
    expect(etiquetteGraduation(6, indice)).toBe('');
    expect(marqueGraduation(9, indice)).toBe('choisie');
    expect(marqueGraduation(7, indice)).toBeNull();
  });
  it('solution : toutes les graduations écrites ; réponse « choisie » à côté de la bonne arrivée « juste »', () => {
    const solution = { ...choix, solution: true };
    for (let v = 0; v <= 10; v += 1) expect(etiquetteGraduation(v, solution)).toBe(String(v));
    expect(marqueGraduation(9, solution)).toBe('choisie');
    expect(marqueGraduation(7, solution)).toBe('juste');
    expect(marqueGraduation(7, { ...solution, choisie: 7 })).toBe('juste');
    expect(marqueGraduation(5, { ...solution, choisie: null })).toBeNull();
  });
});
