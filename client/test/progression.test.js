// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  BOUTONS_FIN,
  additionnerTotaux,
  compacterEnvois,
  totauxEnvoi,
  MESSAGES_FIN,
  NIVEAU_MAX,
  NIVEAU_MIN,
  LIBELLES_NOTION,
  bilanSerie,
  etatNotion,
  niveauValide,
  fusionnerSerie,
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

  it('même seuil que le passage de niveau : une série qui débloque le niveau suivant rend la notion acquise', () => {
    for (let bonnes = 0; bonnes <= 5; bonnes++) {
      const monte = ['monte', 'sommet'].includes(bilanSerie(1, bonnes).issue);
      expect(etatNotion({ niveau: 1, bonnes }) === 'acquise').toBe(monte);
    }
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

  describe('fusionnerSerie : sans comparer les horloges', () => {
    // dates volontairement trompeuses : horloge du navigateur en avance, puis en retard
    const locale = { niveau: 1, bonnes: 2, le: '2099-01-01T00:00:00.000Z' };
    const serveur = { niveau: 2, bonnes: 5, le: '2000-01-01T00:00:00.000Z' };
    const t = (series) => ({ bonnes: 0, exercices: 5 * series });

    it('tout reçu par le serveur : sa série fait foi, même si la date locale paraît plus récente', () => {
      expect(fusionnerSerie(locale, serveur, { totalLocal: t(3), totalServeur: t(3), enAttente: t(0) })).toEqual(serveur);
    });

    it('série encore en attente d’envoi : la série du navigateur, même si sa date paraît plus ancienne', () => {
      const ancienne = { ...locale, le: '1999-01-01T00:00:00.000Z' };
      const recenteServeur = { ...serveur, le: '2099-01-01T00:00:00.000Z' };
      expect(fusionnerSerie(ancienne, recenteServeur, { totalLocal: t(4), totalServeur: t(3), enAttente: t(1) })).toEqual(ancienne);
    });

    it('serveur en retard (sauvegarde perdue) : le navigateur, qui compte plus de séries', () => {
      expect(fusionnerSerie(locale, serveur, { totalLocal: t(5), totalServeur: t(2), enAttente: t(0) })).toEqual(locale);
    });

    it('navigateur en retard (ou comptes inconnus) : le serveur', () => {
      expect(fusionnerSerie(locale, serveur, { totalLocal: t(1), totalServeur: t(4), enAttente: t(0) })).toEqual(serveur);
      expect(fusionnerSerie(locale, serveur)).toEqual(serveur);
    });

    it('une seule série connue ou illisible', () => {
      expect(fusionnerSerie(null, serveur)).toEqual(serveur);
      expect(fusionnerSerie(locale, null, { enAttente: t(0) })).toEqual(locale);
      expect(fusionnerSerie(locale, { niveau: 9, bonnes: 1 })).toEqual(locale);
      expect(fusionnerSerie(null, undefined)).toBeNull();
    });
  });
});

describe('compacterEnvois : file bornée sans perte', () => {
  const envoi = (id, operation, bonnes, numero, niveau = 1) => ({ id, operation, niveau, serie: { niveau: 1, bonnes, numero } });

  it('sous la limite : inchangée', () => {
    const file = [envoi('a', 'addition', 1, 1)];
    expect(compacterEnvois(file, 3)).toEqual(file);
  });

  it('au-delà : l’envoi le plus ancien est fusionné dans le suivant de la même notion (cumul exact, niveau max)', () => {
    const file = [
      envoi('a', 'addition', 4, 1),
      envoi('b', 'division', 2, 2),
      envoi('c', 'addition', 1, 3, 2),
      { id: 'd', operation: 'division', niveau: 2 },
    ];
    const compacte = compacterEnvois(file, 3);
    expect(compacte.map((e) => e.id)).toEqual(['b', 'c', 'd']);
    expect(compacte[1]).toEqual({
      id: 'c',
      operation: 'addition',
      niveau: 2,
      serie: { niveau: 1, bonnes: 1, numero: 3, cumul: { bonnes: 4, exercices: 5 }, niveauxReussis: [1] },
    });
    const encore = compacterEnvois(compacte, 2);
    // envoi sans série : il reprend la série de l'envoi fusionné (numéro conservé, ordre croissant préservé)
    expect(encore).toEqual([compacte[1], { id: 'd', operation: 'division', niveau: 2, serie: { niveau: 1, bonnes: 2, numero: 2 } }]);
    const total = (f) => f.reduce((t, e) => additionnerTotaux(t, totauxEnvoi(e)), { bonnes: 0, exercices: 0 });
    expect(total(encore)).toEqual(total(file));
  });

  it('cumuls déjà regroupés : additionnés', () => {
    const a = { ...envoi('a', 'addition', 3, 1), serie: { niveau: 1, bonnes: 3, numero: 1, cumul: { bonnes: 2, exercices: 10 } } };
    const b = { ...envoi('b', 'addition', 1, 2), serie: { niveau: 1, bonnes: 1, numero: 2, cumul: { bonnes: 1, exercices: 5 } } };
    expect(compacterEnvois([a, b], 1)[0].serie.cumul).toEqual({ bonnes: 6, exercices: 20 });
    expect(totauxEnvoi(null)).toEqual({ bonnes: 0, exercices: 0 });
    // séries 3/5 : aucune montée à rejouer
    expect(compacterEnvois([a, b], 1)[0].serie.niveauxReussis).toBeUndefined();
  });

  it('séries réussies regroupées : chaque montée reste justifiable par le serveur, niveau local inchangé', () => {
    const serie = (niveau, bonnes, numero, extra = {}) => ({ niveau, bonnes, numero, ...extra });
    const file = [
      { id: 'a', operation: 'addition', niveau: 2, serie: serie(1, 5, 1) },
      { id: 'b', operation: 'addition', niveau: 3, serie: serie(2, 4, 2) },
      { id: 'c', operation: 'addition', niveau: 3, serie: serie(3, 5, 3) },
    ];
    const [seul] = compacterEnvois(file, 1);
    expect(seul.niveau).toBe(3);
    expect(seul.serie).toEqual({ niveau: 3, bonnes: 5, numero: 3, cumul: { bonnes: 9, exercices: 10 }, niveauxReussis: [1, 2] });
    // envoi sans série absorbant une série réussie : il la reprend telle quelle (niveau compris)
    const sansSerie = compacterEnvois([file[0], { id: 'd', operation: 'addition', niveau: 2 }], 1)[0];
    expect(sansSerie.serie).toEqual(file[0].serie);
  });
});
