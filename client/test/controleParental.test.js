// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { genererQuestion, nombreEnLettres, reponseCorrecte } from '../src/logique/controleParental.js';

describe('Nombres en toutes lettres', () => {
  it.each([
    [0, 'zéro'], [7, 'sept'], [11, 'onze'], [16, 'seize'], [17, 'dix-sept'], [20, 'vingt'],
    [21, 'vingt et un'], [22, 'vingt-deux'], [38, 'trente-huit'], [41, 'quarante et un'], [55, 'cinquante-cinq'],
    [61, 'soixante et un'], [70, 'soixante-dix'], [71, 'soixante et onze'], [77, 'soixante-dix-sept'],
    [80, 'quatre-vingts'], [81, 'quatre-vingt-un'], [90, 'quatre-vingt-dix'], [91, 'quatre-vingt-onze'], [99, 'quatre-vingt-dix-neuf'],
  ])('%i → %s', (n, lettres) => {
    expect(nombreEnLettres(n)).toBe(lettres);
  });

  it('refuse les nombres hors 0–99', () => {
    expect(() => nombreEnLettres(100)).toThrow(RangeError);
    expect(() => nombreEnLettres(-1)).toThrow(RangeError);
    expect(() => nombreEnLettres(1.5)).toThrow(RangeError);
  });
});

describe('Question de contrôle parental', () => {
  it('addition de deux nombres à deux chiffres, écrite sans aucun chiffre', () => {
    for (const hasard of [0, 0.25, 0.5, 0.75, 0.999]) {
      const q = genererQuestion(() => hasard);
      expect(q.a).toBeGreaterThanOrEqual(21);
      expect(q.a).toBeLessThanOrEqual(69);
      expect(q.b).toBeGreaterThanOrEqual(12);
      expect(q.b).toBeLessThanOrEqual(29);
      expect(q.reponse).toBe(q.a + q.b);
      expect(q.reponse).toBeLessThan(100);
      expect(q.enonce).not.toMatch(/\d/);
      expect(q.enonce).toBe(`Combien font ${nombreEnLettres(q.a)} plus ${nombreEnLettres(q.b)} ?`);
    }
  });

  it('exemple : trente-sept plus vingt-huit = 65', () => {
    const q = { a: 37, b: 28, reponse: 65 };
    expect(reponseCorrecte(q, '65')).toBe(true);
    expect(reponseCorrecte(q, ' 65 ')).toBe(true);
    expect(reponseCorrecte(q, '64')).toBe(false);
    expect(reponseCorrecte(q, 'soixante-cinq')).toBe(false);
    expect(reponseCorrecte(q, '')).toBe(false);
    expect(reponseCorrecte(q, '6.5e1')).toBe(false);
  });
});
