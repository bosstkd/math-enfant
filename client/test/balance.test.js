// @vitest-environment node
// Jeu « La balance » (logique pure) : génération par niveau (au plus 20 objets par plateau), équilibre, boutons
// « + » / « − » bornés, inclinaison du côté le plus lourd, réponse validée, correction expliquée (calcul à trou),
// règle de mouvement réduit dans les styles.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ANGLE_MAX,
  JEUX_BALANCE,
  NIVEAUX_BALANCE,
  OBJETS_MAX,
  ajouterObjet,
  bornesPlateau,
  calculATrou,
  clePartieBalance,
  enEquilibre,
  genererEnonceBalance,
  genererSerieBalance,
  inclinaison,
  jeuBalance,
  peutAjouter,
  peutRetirer,
  proposeBalance,
  quantiteValide,
  reponseBalance,
  retirerObjet,
} from '../src/logique/balance.js';
import { expliquer } from '../src/logique/feedback.js';
import { partieValide } from '../src/logique/parties.js';
import { estPaiement, sonReponse } from '../src/logique/sons.js';
import { estNegatif } from './motsNegatifs.js';

const TIRAGES = 1000;
const OPERATIONS = ['addition', 'soustraction'];

function hasardGraine(graine) {
  let x = graine;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

describe('Jeux proposés', () => {
  it('addition et soustraction seulement ; multiplication et division plus tard (nouvelle entrée de JEUX_BALANCE)', () => {
    expect(Object.keys(JEUX_BALANCE)).toEqual(OPERATIONS);
    expect(proposeBalance('addition')).toBe(true);
    expect(proposeBalance('soustraction')).toBe(true);
    expect(proposeBalance('multiplication')).toBe(false);
    expect(proposeBalance('division')).toBe(false);
    expect(jeuBalance('division')).toBeNull();
    expect(clePartieBalance('addition')).toBe('balance-addition');
    expect(clePartieBalance('soustraction')).toBe('balance-soustraction');
    expect(() => genererEnonceBalance('division', 1)).toThrow();
  });
});

describe('Génération par niveau', () => {
  it.each(OPERATIONS.flatMap((op) => [1, 2, 3].map((n) => [op, n])))('%s niveau %i : plateaux dans les bornes, au plus 20 objets', (op, niveau) => {
    const [min, max] = NIVEAUX_BALANCE[niveau].total;
    const al = hasardGraine(niveau * 7 + op.length);
    for (let i = 0; i < TIRAGES; i += 1) {
      const e = genererEnonceBalance(op, niveau, al);
      expect(e).toMatchObject({ operation: op, contexte: 'balance', a: e.depart, b: e.resultat });
      const plusGros = Math.max(e.fixe, e.depart);
      expect(plusGros).toBeGreaterThanOrEqual(min);
      expect(plusGros).toBeLessThanOrEqual(max);
      expect(plusGros).toBeLessThanOrEqual(OBJETS_MAX);
      expect(Math.min(e.fixe, e.depart)).toBeGreaterThanOrEqual(1);
      expect(e.resultat).toBeGreaterThanOrEqual(1);
      if (op === 'addition') {
        expect(e.action).toBe('ajouter');
        expect(e.depart + e.resultat).toBe(e.fixe);
      } else {
        expect(e.action).toBe('retirer');
        expect(e.depart - e.resultat).toBe(e.fixe);
      }
    }
  });

  it('niveau le plus élevé : exactement le plafond de 20 objets atteint, jamais dépassé', () => {
    const al = hasardGraine(11);
    const totaux = Array.from({ length: TIRAGES }, () => genererEnonceBalance('addition', 3, al).fixe);
    expect(Math.max(...totaux)).toBe(20);
  });

  it('niveau illisible → niveau 1', () => {
    const e = genererEnonceBalance('addition', 'abc', hasardGraine(2));
    expect(e.fixe).toBeLessThanOrEqual(10);
  });

  it('série de 5 calculs distincts, reprise acceptée par partieValide', () => {
    for (const op of OPERATIONS) {
      const serie = genererSerieBalance(op, 2, hasardGraine(5));
      expect(serie).toHaveLength(5);
      expect(new Set(serie.map((e) => e.enonce)).size).toBe(5);
      expect(partieValide({ niveau: 2, serie, index: 0, premiers: [], brouillon: 4 }, { operation: op, niveau: 2 })).not.toBeNull();
    }
  });

  it('calcul à trou affiché', () => {
    expect(calculATrou({ operation: 'addition', depart: 5, fixe: 8 })).toBe('5 + ? = 8');
    expect(calculATrou({ operation: 'soustraction', depart: 9, fixe: 4 })).toBe('9 − ? = 4');
  });
});

describe('Plateau, équilibre et réponse', () => {
  const add = { operation: 'addition', action: 'ajouter', depart: 5, fixe: 8, resultat: 3 };
  const sous = { operation: 'soustraction', action: 'retirer', depart: 9, fixe: 4, resultat: 5 };

  it('bornes : addition de départ à 20, soustraction de 0 à départ', () => {
    expect(bornesPlateau(add)).toEqual([5, OBJETS_MAX]);
    expect(bornesPlateau(sous)).toEqual([0, 9]);
  });

  it('« + » / « − » : un objet à la fois, sans sortir des bornes', () => {
    expect(ajouterObjet(add, 5)).toBe(6);
    expect(retirerObjet(add, 6)).toBe(5);
    expect(peutRetirer(add, 5)).toBe(false);
    expect(retirerObjet(add, 5)).toBe(5);
    expect(peutAjouter(add, 20)).toBe(false);
    expect(ajouterObjet(add, 20)).toBe(20);
    expect(retirerObjet(sous, 9)).toBe(8);
    expect(peutAjouter(sous, 9)).toBe(false);
    expect(retirerObjet(sous, 0)).toBe(0);
  });

  it('brouillon : quantité lisible dans les bornes, sinon le départ', () => {
    expect(quantiteValide(7, add)).toBe(7);
    expect(quantiteValide(4, add)).toBe(5);
    expect(quantiteValide(21, add)).toBe(5);
    expect(quantiteValide(null, sous)).toBe(9);
    expect(quantiteValide('3', sous)).toBe(9);
    expect(quantiteValide(0, sous)).toBe(0);
  });

  it('équilibre : autant d’objets des deux côtés ; réponse = objets ajoutés / retirés, juste seulement à l’équilibre', () => {
    for (const e of [add, sous]) {
      const [min, max] = bornesPlateau(e);
      for (let q = min; q <= max; q += 1) {
        expect(enEquilibre(e, q)).toBe(q === e.fixe);
        expect(reponseBalance(e, q) === e.resultat).toBe(q === e.fixe);
      }
    }
    expect(reponseBalance(add, 8)).toBe(3);
    expect(reponseBalance(add, 5)).toBe(0);
    expect(reponseBalance(sous, 4)).toBe(5);
    expect(reponseBalance(sous, 9)).toBe(0);
  });

  it('inclinaison : penche du côté le plus lourd, angle borné', () => {
    expect(inclinaison(8, 5)).toEqual({ penche: 'gauche', angle: -9 });
    expect(inclinaison(4, 9)).toEqual({ penche: 'droite', angle: 15 });
    expect(inclinaison(4, 5)).toEqual({ penche: 'droite', angle: 3 });
    expect(inclinaison(6, 6)).toEqual({ penche: 'equilibre', angle: 0 });
    expect(inclinaison(20, 0).angle).toBe(-ANGLE_MAX);
  });
});

describe('Correction expliquée (calcul à trou)', () => {
  it('addition : question et solution à trou, illustration des objets, sans scène de retenue', () => {
    const x = expliquer({ operation: 'addition', contexte: 'balance', depart: 7, fixe: 12, a: 7, b: 5, resultat: 5 });
    expect(x.question).toBe('7 + ? = 12');
    expect(x.solution).toBe('7 + 5 = 12');
    expect(x.indice).toBe('Compte de 7 jusqu’à 12 !');
    expect(x.phrase).toContain('équilibre');
    expect(x.retenue).toBeUndefined();
    expect(x.groupes.map((g) => g.nombre)).toEqual([7, 5]);
    expect(x.groupesIndice.map((g) => g.nombre)).toEqual([7]);
  });

  it('soustraction : objets retirés barrés dans la solution, aucun dans l’indice', () => {
    const x = expliquer({ operation: 'soustraction', contexte: 'balance', depart: 13, fixe: 6, a: 13, b: 7, resultat: 7 });
    expect(x.question).toBe('13 − ? = 6');
    expect(x.solution).toBe('13 − 7 = 6');
    expect(x.groupes).toMatchObject([{ nombre: 13, enleves: 7 }]);
    expect(x.groupesIndice).toMatchObject([{ nombre: 13, enleves: 0 }]);
    expect(x.retenue).toBeUndefined();
  });

  it.each(OPERATIONS)('%s, tous niveaux : indice et question sans le résultat (sauf nombre de l’énoncé), textes bienveillants', (op) => {
    for (const niveau of [1, 2, 3]) {
      const al = hasardGraine(niveau + 30);
      for (let i = 0; i < 200; i += 1) {
        const e = genererEnonceBalance(op, niveau, al);
        const x = expliquer(e);
        expect(x.question).toBe(calculATrou(e));
        const nombres = (t) => (t.match(/\d+/g) ?? []).map(Number);
        for (const n of nombres(x.indice)) expect([e.depart, e.fixe]).toContain(n);
        for (const t of [x.phrase, x.indice, x.solution]) expect(estNegatif(t), t).toBe(false);
        const morceaux = x.groupes.reduce((s, g) => s + g.morceaux.length, 0);
        expect(morceaux).toBeLessThanOrEqual(24);
      }
    }
  });

  it('sons : bravo / encourage (ce n’est pas un paiement)', () => {
    const e = genererEnonceBalance('addition', 1, hasardGraine(3));
    expect(estPaiement(e)).toBe(false);
    expect(sonReponse(e, true)).toBe('bravo');
    expect(sonReponse(e, false)).toBe('encourage');
  });
});

describe('Styles : mouvement réduit', () => {
  it('la balance change d’inclinaison sans transition en mouvement réduit', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.balance__fleau \{[^}]*transition-property: transform;/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.balance \* \{\s*transition: none;/);
  });
});
