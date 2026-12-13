// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { avecRetenue, sceneRetenue } from '../src/logique/retenue.js';
import { expliquer } from '../src/logique/feedback.js';
import { genererSerie } from '../src/logique/generateur.js';
import { genererSerieBoutique } from '../src/logique/boutique.js';
import { estNegatif } from './motsNegatifs.js';

const add = (a, b) => ({ operation: 'addition', a, b, resultat: a + b });
const sous = (a, b) => ({ operation: 'soustraction', a, b, resultat: a - b });

describe('Détection « avec retenue »', () => {
  it('cas de la story : 38 + 25 oui, 32 + 41 non, 52 − 17 oui, 58 − 23 non', () => {
    expect(avecRetenue(add(38, 25))).toBe(true);
    expect(avecRetenue(add(32, 41))).toBe(false);
    expect(avecRetenue(sous(52, 17))).toBe(true);
    expect(avecRetenue(sous(58, 23))).toBe(false);
  });

  it('cas limites : unités qui font juste 10, petits nombres, 100 €', () => {
    expect(avecRetenue(add(5, 5))).toBe(true);
    expect(avecRetenue(add(4, 5))).toBe(false);
    expect(avecRetenue(add(0, 0))).toBe(false);
    expect(avecRetenue(sous(10, 5))).toBe(true);
    expect(avecRetenue(sous(9, 4))).toBe(false);
    expect(avecRetenue(sous(7, 7))).toBe(false);
    expect(avecRetenue(sous(100, 37))).toBe(true);
  });

  it('addition de plusieurs articles (petite boutique) : somme des unités', () => {
    expect(avecRetenue({ operation: 'addition', termes: [12, 3, 4] })).toBe(false);
    expect(avecRetenue({ operation: 'addition', termes: [12, 3, 6] })).toBe(true);
  });

  it('jamais de retenue pour la multiplication et la division', () => {
    expect(avecRetenue({ operation: 'multiplication', a: 7, b: 8, resultat: 56 })).toBe(false);
    expect(avecRetenue({ operation: 'division', a: 56, b: 8, resultat: 7 })).toBe(false);
  });
});

describe('Scène de la correction', () => {
  it('sans retenue : aucune scène', () => {
    expect(sceneRetenue(add(32, 41))).toBeNull();
    expect(sceneRetenue(sous(58, 23))).toBeNull();
  });

  it('addition : les nombres en barres et cubes, puis 10 cubes regroupés en une barre', () => {
    expect(sceneRetenue(add(38, 25))).toEqual({
      type: 'regroupement',
      termes: [{ dizaines: 3, unites: 8 }, { dizaines: 2, unites: 5 }],
      dizaines: 5,
      paquets: 1,
      unites: 3,
    });
    // 3 articles : 19 + 9 + 9 → 27 cubes = 2 paquets de 10 et 7 cubes.
    expect(sceneRetenue({ operation: 'addition', termes: [19, 9, 9] })).toMatchObject({ dizaines: 1, paquets: 2, unites: 7 });
  });

  it('soustraction : une barre échangée contre 10 cubes avant le retrait', () => {
    expect(sceneRetenue(sous(52, 17))).toEqual({
      type: 'echange',
      depart: { dizaines: 5, unites: 2 },
      enleve: { dizaines: 1, unites: 7 },
    });
  });

  it('le dessin final compte toujours le bon résultat', () => {
    for (let a = 0; a <= 100; a += 1) {
      for (let b = 0; b <= Math.min(a, 100 - a); b += 1) {
        const r = sceneRetenue(add(a, b));
        if (r) expect(10 * (r.dizaines + r.paquets) + r.unites).toBe(a + b);
      }
      for (let b = 0; b <= a; b += 1) {
        const r = sceneRetenue(sous(a, b));
        if (!r) continue;
        const { depart, enleve } = r;
        const barres = depart.dizaines - 1 - enleve.dizaines;
        expect(barres).toBeGreaterThanOrEqual(0);
        expect(10 * barres + depart.unites + 10 - enleve.unites).toBe(a - b);
      }
    }
  });
});

describe('Explication avec retenue', () => {
  it('phrase courte et bienveillante, indice sans le résultat', () => {
    for (const ex of [add(38, 25), sous(52, 17), add(9, 9), sous(100, 37)]) {
      const e = expliquer(ex);
      expect(e.retenue).toBeTruthy();
      for (const texte of [e.phrase, e.indice]) {
        expect(texte.split(/[.!?]\s/).length, texte).toBe(1);
        expect(texte.length).toBeLessThanOrEqual(70);
        expect(estNegatif(texte), texte).toBe(false);
      }
      expect(e.indice).not.toContain(String(ex.resultat));
      expect(e.phrase).toContain(String(ex.resultat));
    }
  });

  it('sans retenue : explication inchangée (aucune scène)', () => {
    expect(expliquer(add(32, 41))).not.toHaveProperty('retenue');
    expect(expliquer(add(32, 41)).indice).toBe('32 et encore 41 : compte tout !');
    expect(expliquer(sous(58, 23))).not.toHaveProperty('retenue');
  });

  it('s’applique aux exercices (niveaux 1–3) et à la petite boutique', () => {
    let hasard = 0;
    const aleatoire = () => {
      hasard = (hasard * 9301 + 49297) % 233280;
      return hasard / 233280;
    };
    const vus = { exercices: 0, boutique: 0 };
    for (const operation of ['addition', 'soustraction']) {
      for (const niveau of [1, 2, 3]) {
        for (let i = 0; i < 20; i += 1) {
          for (const ex of genererSerie(operation, niveau, aleatoire)) if (expliquer(ex).retenue) vus.exercices += 1;
          for (const ex of genererSerieBoutique(operation, niveau, aleatoire)) {
            const e = expliquer(ex);
            expect(Boolean(e.retenue)).toBe(avecRetenue(ex));
            if (e.retenue) vus.boutique += 1;
          }
        }
      }
    }
    expect(vus.exercices).toBeGreaterThan(0);
    expect(vus.boutique).toBeGreaterThan(0);
  });
});
