// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  MESSAGES_BRAVO,
  MESSAGES_ENCOURAGEMENT,
  OBJETS,
  choisirMessage,
  expliquer,
} from '../src/logique/feedback.js';
import { OPERATIONS } from '../src/data/operations.js';
import { genererExercice } from '../src/logique/generateur.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';

// Tous les exercices possibles au niveau 1 (mêmes bornes que NIVEAUX[1]).
function tousLesExercices() {
  const liste = [];
  for (let r = 0; r <= 20; r += 1) for (let a = 0; a <= r; a += 1) liste.push({ operation: 'addition', a, b: r - a, resultat: r });
  for (let a = 0; a <= 20; a += 1) for (let b = 0; b <= a; b += 1) liste.push({ operation: 'soustraction', a, b, resultat: a - b });
  for (let a = 1; a <= 5; a += 1) for (let b = 1; b <= 10; b += 1) liste.push({ operation: 'multiplication', a, b, resultat: a * b });
  for (let b = 1; b <= 5; b += 1) for (let q = 1; q <= 10; q += 1) liste.push({ operation: 'division', a: b * q, b, resultat: q });
  return liste;
}

describe('Banque de messages', () => {
  it('le détecteur reconnaît bien les mots négatifs', () => {
    for (const m of ['C’est faux', 'Nul !', 'Raté…', 'raté', 'Mauvaise réponse', 'Erreur', 'Non', 'échec']) {
      expect(m).toMatch(MOTS_NEGATIFS);
    }
  });

  it('aucun message ne contient de mot négatif', () => {
    for (const m of [...MESSAGES_BRAVO, ...MESSAGES_ENCOURAGEMENT]) expect(m).not.toMatch(MOTS_NEGATIFS);
  });

  it('aucune explication ne contient de mot négatif', () => {
    for (const e of tousLesExercices()) {
      const { phrase, solution } = expliquer(e);
      expect(phrase).not.toMatch(MOTS_NEGATIFS);
      expect(solution).not.toMatch(MOTS_NEGATIFS);
    }
  });

  it('niveaux 2 et 3 : aucune explication ne contient de mot négatif', () => {
    for (const niveau of [2, 3]) {
      for (const op of OPERATIONS) {
        for (let i = 0; i < 500; i += 1) {
          const { phrase, solution } = expliquer(genererExercice(op.id, niveau));
          expect(phrase).not.toMatch(MOTS_NEGATIFS);
          expect(solution).not.toMatch(MOTS_NEGATIFS);
        }
      }
    }
  });

  it('messages courts (une phrase courte) et variés', () => {
    for (const m of [...MESSAGES_BRAVO, ...MESSAGES_ENCOURAGEMENT]) expect(m.length).toBeLessThanOrEqual(40);
    expect(new Set(MESSAGES_BRAVO).size).toBeGreaterThanOrEqual(3);
    expect(new Set(MESSAGES_ENCOURAGEMENT).size).toBeGreaterThanOrEqual(3);
  });

  it('choisirMessage pioche dans la bonne liste, y compris aux bornes du hasard', () => {
    expect(choisirMessage(true, () => 0)).toBe(MESSAGES_BRAVO[0]);
    expect(choisirMessage(true, () => 0.9999)).toBe(MESSAGES_BRAVO.at(-1));
    expect(choisirMessage(false, () => 0)).toBe(MESSAGES_ENCOURAGEMENT[0]);
    expect(choisirMessage(false, () => 0.9999)).toBe(MESSAGES_ENCOURAGEMENT.at(-1));
  });
});

describe('Explications illustrées', () => {
  const total = (groupes) => groupes.reduce((s, g) => s + g.nombre - g.enleves, 0);

  it('chaque opération a un objet à dessiner', () => {
    for (const op of OPERATIONS) expect(OBJETS[op.id]).toBeTruthy();
  });

  it('compter les objets donne toujours le résultat (division : objets d’un groupe)', () => {
    for (const e of tousLesExercices()) {
      const x = expliquer(e);
      if (e.operation === 'division') {
        expect(total(x.groupes)).toBe(e.a);
        expect(x.groupes[0].nombre).toBe(e.resultat);
      } else {
        expect(total(x.groupes)).toBe(e.resultat);
      }
      expect(x.phrase).toContain(String(e.resultat));
    }
  });

  it('addition : deux groupes a et b réunis par +', () => {
    const x = expliquer({ operation: 'addition', a: 3, b: 4, resultat: 7 });
    expect(x.groupes.map((g) => g.nombre)).toEqual([3, 4]);
    expect(x.signe).toBe('+');
    expect(x.solution).toBe('3 + 4 = 7');
    expect(x.objet).toBe('🍎');
  });

  it('soustraction : un groupe de a dont b objets sont enlevés', () => {
    const x = expliquer({ operation: 'soustraction', a: 9, b: 4, resultat: 5 });
    expect(x.groupes).toEqual([{ nombre: 9, enleves: 4 }]);
    expect(x.solution).toBe('9 − 4 = 5');
  });

  it('multiplication : a groupes de b', () => {
    const x = expliquer({ operation: 'multiplication', a: 3, b: 4, resultat: 12 });
    expect(x.groupes).toHaveLength(3);
    expect(x.groupes.every((g) => g.nombre === 4)).toBe(true);
    expect(x.phrase).toBe('3 groupes de 4, ça fait 12 en tout.');
    expect(expliquer({ operation: 'multiplication', a: 1, b: 4, resultat: 4 }).phrase).toMatch(/^1 groupe de/);
  });

  it('division : a partagés en b groupes de même taille', () => {
    const x = expliquer({ operation: 'division', a: 12, b: 3, resultat: 4 });
    expect(x.groupes).toHaveLength(3);
    expect(x.groupes.every((g) => g.nombre === 4)).toBe(true);
    expect(x.solution).toBe('12 ÷ 3 = 4');
  });

  it('opération inconnue : erreur explicite', () => {
    expect(() => expliquer({ operation: 'racine', a: 1, b: 1, resultat: 1 })).toThrow();
  });
});
