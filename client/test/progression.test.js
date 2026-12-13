// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  BOUTONS_FIN,
  MESSAGES_FIN,
  NIVEAU_MAX,
  NIVEAU_MIN,
  LIBELLES_NOTION,
  bilanSerie,
  etatNotion,
  niveauValide,
  serieLaPlusRecente,
  serieValide,
} from '../src/logique/progression.js';
import { NIVEAUX } from '../src/logique/generateur.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';

describe('Règle de passage de niveau', () => {
  it('3 niveaux par opération, tous présents dans le générateur', () => {
    expect([NIVEAU_MIN, NIVEAU_MAX]).toEqual([1, 3]);
    expect(Object.keys(NIVEAUX).map(Number)).toEqual([1, 2, 3]);
  });

  it.each([4, 5])('%i bonnes réponses sur 5 : niveau suivant débloqué', (bonnes) => {
    expect(bilanSerie(1, bonnes)).toEqual({ niveau: 2, issue: 'monte' });
    expect(bilanSerie(2, bonnes)).toEqual({ niveau: 3, issue: 'monte' });
  });

  it.each([4, 5])('%i bonnes réponses au niveau 3 : on reste au sommet', (bonnes) => {
    expect(bilanSerie(3, bonnes)).toEqual({ niveau: 3, issue: 'sommet' });
  });

  it.each([0, 1, 2])('%i bonne(s) réponse(s) : rejouer le même niveau, sans rétrogradation', (bonnes) => {
    for (const niveau of [1, 2, 3]) expect(bilanSerie(niveau, bonnes)).toEqual({ niveau, issue: 'rejouer' });
  });

  it('3 bonnes réponses : on continue au même niveau', () => {
    for (const niveau of [1, 2, 3]) expect(bilanSerie(niveau, 3)).toEqual({ niveau, issue: 'continue' });
  });

  it('le niveau ne descend jamais, quel que soit le résultat', () => {
    for (const niveau of [1, 2, 3]) {
      for (let bonnes = 0; bonnes <= 5; bonnes += 1) {
        expect(bilanSerie(niveau, bonnes).niveau).toBeGreaterThanOrEqual(niveau);
        expect(bilanSerie(niveau, bonnes).niveau).toBeLessThanOrEqual(NIVEAU_MAX);
      }
    }
  });

  it('niveauValide ramène toute valeur entre 1 et 3', () => {
    expect(niveauValide(2)).toBe(2);
    expect(niveauValide('3')).toBe(3);
    expect(niveauValide(0)).toBe(1);
    expect(niveauValide(9)).toBe(3);
    expect(niveauValide(1.5)).toBe(1);
    expect(niveauValide(undefined)).toBe(1);
    expect(niveauValide('abc')).toBe(1);
  });

  it('messages de fin : une phrase courte, bienveillante, sans chiffre', () => {
    for (const issue of ['monte', 'sommet', 'continue', 'rejouer']) {
      expect(MESSAGES_FIN[issue]).not.toMatch(MOTS_NEGATIFS);
      expect(MESSAGES_FIN[issue]).not.toMatch(/\d/);
      expect(MESSAGES_FIN[issue].length).toBeLessThanOrEqual(40);
      expect(BOUTONS_FIN[issue].split(' ').length).toBeLessThanOrEqual(2);
    }
  });
});

describe('État des notions (tableau de progression)', () => {
  it('acquise à 4 sur 5 ou plus, à revoir en dessous, à découvrir si jamais jouée', () => {
    expect(etatNotion({ niveau: 1, bonnes: 4 })).toBe('acquise');
    expect(etatNotion({ niveau: 3, bonnes: 5 })).toBe('acquise');
    expect(etatNotion({ niveau: 2, bonnes: 3 })).toBe('a-revoir');
    expect(etatNotion({ niveau: 1, bonnes: 0 })).toBe('a-revoir');
    expect(etatNotion(null)).toBe('a-decouvrir');
  });

  it('libellés courts (1–2 mots) sans mot négatif', () => {
    for (const l of Object.values(LIBELLES_NOTION)) {
      expect(l).not.toMatch(MOTS_NEGATIFS);
      expect(l.split(/\s+/).length).toBeLessThanOrEqual(2);
    }
  });

  it('serieValide : bornes et date', () => {
    expect(serieValide({ niveau: 2, bonnes: 5, le: '2026-12-01T10:00:00Z' })).toEqual({ niveau: 2, bonnes: 5, le: '2026-12-01T10:00:00Z' });
    expect(serieValide({ niveau: 2, bonnes: 3, le: 'hier' })).toEqual({ niveau: 2, bonnes: 3, le: null });
    expect(serieValide({ niveau: 4, bonnes: 3 })).toBeNull();
    expect(serieValide({ niveau: 1, bonnes: 6 })).toBeNull();
    expect(serieValide({ niveau: 1, bonnes: 1.5 })).toBeNull();
    expect(serieValide(null)).toBeNull();
  });

  it('serieLaPlusRecente : compare les dates', () => {
    const vieille = { niveau: 1, bonnes: 5, le: '2026-12-01T10:00:00Z' };
    const recente = { niveau: 1, bonnes: 2, le: '2026-12-02T10:00:00Z' };
    expect(serieLaPlusRecente(vieille, recente)).toBe(recente);
    expect(serieLaPlusRecente(recente, vieille)).toBe(recente);
    expect(serieLaPlusRecente(null, vieille)).toBe(vieille);
    expect(serieLaPlusRecente(vieille, null)).toBe(vieille);
    expect(serieLaPlusRecente({ niveau: 1, bonnes: 1, le: null }, vieille)).toBe(vieille);
  });
});
