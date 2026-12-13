// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  MORCEAUX_MAX,
  SEUIL_OBJETS,
  morceauxGroupe,
  MESSAGES_BRAVO,
  MESSAGES_ENCOURAGEMENT,
  OBJETS,
  choisirMessage,
  expliquer,
} from '../src/logique/feedback.js';
import { OPERATIONS } from '../src/data/operations.js';
import { genererEnonceBoutique } from '../src/logique/boutique.js';
import { genererExercice } from '../src/logique/generateur.js';
import { MOTS_NEGATIFS, estNegatif } from './motsNegatifs.js';

// Tous les exercices possibles au niveau 1 (mêmes bornes que NIVEAUX[1]).
// Hasard reproductible (générateur congruentiel), pour parcourir de nombreux énoncés de la boutique.
function hasardFixe(graine) {
  let x = graine;
  return () => {
    x = (x * 48271) % 2147483647;
    return x / 2147483647;
  };
}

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
      const { phrase, solution, indice } = expliquer(e);
      for (const t of [phrase, solution, indice]) expect(estNegatif(t), t).toBe(false);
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
    expect(x.objet).toBe('pomme');
  });

  it('soustraction : un groupe de a dont b objets sont enlevés', () => {
    const x = expliquer({ operation: 'soustraction', a: 9, b: 4, resultat: 5 });
    expect(x.groupes).toMatchObject([{ nombre: 9, enleves: 4 }]);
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

  it('division : l’illustration de l’indice ne révèle pas le quotient (objets non partagés, à grouper soi-même)', () => {
    const avecBoutique = [
      ...[1, 2, 3].flatMap((n) => exercicesDuNiveau(n)),
      ...[1, 2, 3].flatMap((n) => Array.from({ length: 60 }, (_, i) => genererEnonceBoutique('division', n, hasardFixe(i + 1)))),
    ];
    for (const e of avecBoutique.filter((x) => x.operation === 'division')) {
      const x = expliquer(e);
      expect(x.groupesIndice, JSON.stringify(e)).toHaveLength(1);
      const [g] = x.groupesIndice;
      expect(g.nombre).toBe(e.a);
      // Dessiné en paquets de 10 et objets seuls : aucun paquet ni groupe de la taille du quotient (sauf 10 = paquet).
      expect(g.morceaux.reduce((s, m) => s + m.valeur, 0)).toBe(e.a);
      expect(g.morceaux.every((m) => m.valeur === 1 || m.valeur === 10)).toBe(true);
      expect(g.morceaux.length).toBeLessThanOrEqual(MORCEAUX_MAX);
      // La solution, elle, montre les groupes faits.
      expect(x.groupes).toHaveLength(e.b);
    }
  });

  it('autres opérations : l’indice montre la même illustration que la solution', () => {
    for (const e of tousLesExercices().filter((x) => x.operation !== 'division')) {
      const x = expliquer(e);
      expect(x.groupesIndice).toEqual(x.groupes);
    }
  });

  it('opération inconnue : erreur explicite', () => {
    expect(() => expliquer({ operation: 'racine', a: 1, b: 1, resultat: 1 })).toThrow();
  });
});

// Tous les exercices possibles d'un niveau (mêmes bornes que NIVEAUX[niveau]).
const BORNES = {
  1: { somme: [0, 20], tables: [1, 5] },
  2: { somme: [10, 30], tables: [2, 7] },
  3: { somme: [20, 50], tables: [6, 10] },
};
function exercicesDuNiveau(niveau) {
  const { somme: [min, max], tables: [tmin, tmax] } = BORNES[niveau];
  const liste = [];
  for (let r = min; r <= max; r += 1) for (let a = 0; a <= r; a += 1) liste.push({ operation: 'addition', a, b: r - a, resultat: r });
  for (let a = min; a <= max; a += 1) for (let b = 0; b <= a; b += 1) liste.push({ operation: 'soustraction', a, b, resultat: a - b });
  for (let a = tmin; a <= tmax; a += 1) for (let b = 1; b <= 10; b += 1) liste.push({ operation: 'multiplication', a, b, resultat: a * b });
  for (let b = tmin; b <= tmax; b += 1) for (let q = 1; q <= 10; q += 1) liste.push({ operation: 'division', a: b * q, b, resultat: q });
  return liste;
}

describe('Illustrations compactes (dizaines, paquets)', () => {
  const morceaux = (x) => x.groupes.flatMap((g) => g.morceaux);
  const valeurGardee = (g) => g.morceaux.filter((m) => !m.enleve).reduce((s, m) => s + m.valeur, 0);
  const valeurEnlevee = (g) => g.morceaux.filter((m) => m.enleve).reduce((s, m) => s + m.valeur, 0);

  it('morceauxGroupe : dizaines en paquets de 10, puis objets seuls ; enlevés à part', () => {
    expect(morceauxGroupe({ nombre: 23, enleves: 0 })).toEqual([
      { valeur: 10, enleve: false },
      { valeur: 10, enleve: false },
      { valeur: 1, enleve: false },
      { valeur: 1, enleve: false },
      { valeur: 1, enleve: false },
    ]);
    const s = morceauxGroupe({ nombre: 45, enleves: 12 });
    expect(s.filter((m) => !m.enleve).map((m) => m.valeur)).toEqual([10, 10, 10, 1, 1, 1]);
    expect(s.filter((m) => m.enleve).map((m) => m.valeur)).toEqual([10, 1, 1]);
    expect(morceauxGroupe({ nombre: 7, enleves: 0 }, true)).toEqual([{ valeur: 7, enleve: false }]);
    expect(morceauxGroupe({ nombre: 0, enleves: 0 })).toEqual([]);
  });

  it('petits calculs : objets à compter un par un (inchangé)', () => {
    const x = expliquer({ operation: 'multiplication', a: 3, b: 4, resultat: 12 });
    expect(morceaux(x).every((m) => m.valeur === 1)).toBe(true);
    expect(morceaux(x)).toHaveLength(12);
  });

  it('division 50 ÷ 5 : 5 paquets de 10 au lieu de 50 objets', () => {
    const x = expliquer({ operation: 'division', a: 50, b: 5, resultat: 10 });
    expect(morceaux(x)).toEqual(Array.from({ length: 5 }, () => ({ valeur: 10, enleve: false })));
  });

  it('multiplication 10 × 9 : 10 paquets de 9 au lieu de 90 objets', () => {
    const x = expliquer({ operation: 'multiplication', a: 10, b: 9, resultat: 90 });
    expect(x.groupes).toHaveLength(10);
    expect(morceaux(x)).toEqual(Array.from({ length: 10 }, () => ({ valeur: 9, enleve: false })));
  });

  it.each([1, 2, 3])('niveau %i : au plus MORCEAUX_MAX éléments dessinés, et le compte reste juste', (niveau) => {
    for (const e of exercicesDuNiveau(niveau)) {
      const x = expliquer(e);
      expect(morceaux(x).length, `${e.a} ${e.operation} ${e.b}`).toBeLessThanOrEqual(MORCEAUX_MAX);
      for (const g of x.groupes) {
        expect(valeurGardee(g)).toBe(g.nombre - g.enleves);
        expect(valeurEnlevee(g)).toBe(g.enleves);
      }
      const objetsSeuls = morceaux(x).filter((m) => m.valeur === 1).length;
      expect(objetsSeuls).toBeLessThanOrEqual(Math.max(SEUIL_OBJETS, 2 * 9 + 2));
    }
  });
});

describe('Indice avant « Réessayer » : le résultat reste caché', () => {
  it.each([1, 2, 3])('niveau %i : ni l’indice ni la question ne donnent le résultat', (niveau) => {
    for (const e of exercicesDuNiveau(niveau)) {
      const { indice, question } = expliquer(e);
      const nombres = (t) => (t.match(/\d+/g) ?? []).map(Number);
      expect(question).toBe(`${e.a} ${question.split(' ')[1]} ${e.b} = ?`);
      // Le résultat n'apparaît que s'il est égal à l'un des nombres de l'énoncé (ex. 3 + 0).
      for (const n of nombres(indice)) expect([e.a, e.b]).toContain(n);
      expect(indice.length).toBeLessThanOrEqual(60);
    }
  });

  it('modèles d’indice par opération', () => {
    expect(expliquer({ operation: 'addition', a: 3, b: 4, resultat: 7 }).indice).toBe('3 et encore 4 : compte tout !');
    expect(expliquer({ operation: 'soustraction', a: 9, b: 4, resultat: 5 }).indice).toBe('On en enlève 4 sur 9 : compte ceux qui restent !');
    expect(expliquer({ operation: 'multiplication', a: 3, b: 4, resultat: 12 }).indice).toBe('3 groupes de 4 : compte tout !');
    expect(expliquer({ operation: 'division', a: 12, b: 3, resultat: 4 }).indice).toBe('Partage 12 en 3 groupes pareils !');
    expect(expliquer({ operation: 'division', a: 5, b: 1, resultat: 5 }).indice).toBe('Partage 5 en 1 groupe !');
    expect(expliquer({ operation: 'division', a: 12, b: 3, resultat: 4 }).question).toBe('12 ÷ 3 = ?');
  });

  it('addition de 3 termes (panier de la boutique) et objet personnalisé', () => {
    const x = expliquer({ operation: 'addition', a: 3, b: 4, termes: [3, 4, 2], resultat: 9, objet: 'piece' });
    expect(x.indice).toBe('3, 4 et encore 2 : compte tout !');
    expect(x.phrase).toBe('3, 4 et encore 2, on compte tout : 9.');
    expect(x.question).toBe('3 + 4 + 2 = ?');
    expect(x.solution).toBe('3 + 4 + 2 = 9');
    expect(x.groupes.map((g) => g.nombre)).toEqual([3, 4, 2]);
    expect(x.objet).toBe('piece');
  });
});
