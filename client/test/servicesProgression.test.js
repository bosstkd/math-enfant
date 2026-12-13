import { describe, expect, it, vi } from 'vitest';
import {
  CLE_ENVOIS,
  CLE_NIVEAUX,
  CLE_TOTAUX,
  envoisEnAttente,
  totauxLocaux,
  CLE_PROFIL,
  CLE_SERIES,
  seriesLocales,
  synchroniserProgression,
  enregistrerNiveau,
  niveauLocal,
  niveauxLocaux,
  obtenirProfil,
  synchroniserNiveaux,
  envoyerEnAttente,
} from '../src/services/progression.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const reponseJson = (corps, status = 200) => Promise.resolve(new Response(JSON.stringify(corps), { status }));

describe('Profil anonyme', () => {
  it('génère un identifiant aléatoire (UUID), sans nom, et le réutilise', () => {
    const id = obtenirProfil();
    expect(id).toMatch(UUID);
    expect(localStorage.getItem(CLE_PROFIL)).toBe(id);
    expect(obtenirProfil()).toBe(id);
  });

  it('remplace un identifiant illisible', () => {
    localStorage.setItem(CLE_PROFIL, 'Léa');
    expect(obtenirProfil()).toMatch(UUID);
  });
});

describe('Niveaux enregistrés', () => {
  it('niveau 1 par défaut pour chaque opération', () => {
    expect(niveauxLocaux()).toEqual({ addition: 1, soustraction: 1, multiplication: 1, division: 1, dizaines: 1 });
  });

  it('valeurs corrompues : ramenées entre 1 et 3', () => {
    localStorage.setItem(CLE_NIVEAUX, '{"addition": 9, "division": "x"}');
    expect(niveauLocal('addition')).toBe(3);
    expect(niveauLocal('division')).toBe(1);
    localStorage.setItem(CLE_NIVEAUX, 'pas du json');
    expect(niveauLocal('addition')).toBe(1);
  });

  it('enregistrerNiveau garde le niveau localement et l’envoie à l’API (chemin relatif)', async () => {
    fetch.mockImplementation(() => reponseJson({ niveau: 2 }));
    await enregistrerNiveau('addition', 2);
    expect(niveauLocal('addition')).toBe(2);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe(`/api/profils/${obtenirProfil()}/progression/addition`);
    expect(options.method).toBe('PUT');
    expect(JSON.parse(options.body)).toEqual({ niveau: 2 });
  });

  it('jamais de rétrogradation : un niveau plus bas ne remplace pas le niveau atteint', async () => {
    await enregistrerNiveau('soustraction', 3);
    expect(await enregistrerNiveau('soustraction', 1)).toBe(3);
    expect(niveauLocal('soustraction')).toBe(3);
  });

  it('hors ligne : le niveau reste enregistré dans le navigateur', async () => {
    await expect(enregistrerNiveau('division', 2)).resolves.toBe(2);
    expect(niveauLocal('division')).toBe(2);
  });

  it('synchroniserNiveaux récupère le niveau du serveur et garde le plus haut', async () => {
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ addition: 3 }));
    fetch.mockImplementation(() => reponseJson({ niveaux: { addition: 1, multiplication: 2 } }));
    expect(await synchroniserNiveaux()).toEqual({ addition: 3, soustraction: 1, multiplication: 2, division: 1, dizaines: 1 });
    expect(fetch.mock.calls[0][0]).toBe(`/api/profils/${obtenirProfil()}/progression`);
  });

  it('synchroniserNiveaux sans API : niveaux locaux', async () => {
    localStorage.setItem(CLE_NIVEAUX, JSON.stringify({ division: 2 }));
    expect((await synchroniserNiveaux()).division).toBe(2);
    fetch.mockImplementation(() => reponseJson({ erreur: 'x' }, 503));
    expect((await synchroniserNiveaux()).division).toBe(2);
  });

  it('stockage du navigateur indisponible : pas de plantage', async () => {
    const espion = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      expect(obtenirProfil()).toMatch(UUID);
      await expect(enregistrerNiveau('addition', 2)).resolves.toBe(2);
    } finally {
      espion.mockRestore();
    }
  });
});

describe('Dernière série par opération', () => {
  it('aucune série par défaut ; valeurs illisibles ignorées', () => {
    expect(seriesLocales()).toEqual({ addition: null, soustraction: null, multiplication: null, division: null, dizaines: null });
    localStorage.setItem(CLE_SERIES, JSON.stringify({ addition: { niveau: 1, bonnes: 9 }, division: 'x' }));
    expect(seriesLocales().addition).toBeNull();
    localStorage.setItem(CLE_SERIES, 'pas du json');
    expect(seriesLocales().addition).toBeNull();
  });

  it('enregistrerNiveau avec série : gardée localement (datée) et envoyée à l’API', async () => {
    fetch.mockImplementation(() => reponseJson({ niveau: 2 }));
    await enregistrerNiveau('addition', 2, { niveau: 1, bonnes: 4 });
    expect(seriesLocales().addition).toMatchObject({ niveau: 1, bonnes: 4 });
    expect(Number.isNaN(Date.parse(seriesLocales().addition.le))).toBe(false);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ niveau: 2, serie: { niveau: 1, bonnes: 4, id: expect.stringMatching(UUID) } });
  });

  it('la dernière série remplace la précédente', async () => {
    await enregistrerNiveau('addition', 2, { niveau: 1, bonnes: 5 });
    await enregistrerNiveau('addition', 2, { niveau: 2, bonnes: 1 });
    expect(seriesLocales().addition).toMatchObject({ niveau: 2, bonnes: 1 });
  });

  it('synchroniserProgression : tout reçu par le serveur → sa série, quelles que soient les dates', async () => {
    // horloge du navigateur très en avance : la date locale paraît plus récente, elle est ignorée
    localStorage.setItem(
      CLE_SERIES,
      JSON.stringify({
        addition: { niveau: 1, bonnes: 2, le: '2099-01-01T10:00:00.000Z' },
        division: { niveau: 1, bonnes: 2, le: '2099-01-01T10:00:00.000Z' },
      }),
    );
    localStorage.setItem(CLE_TOTAUX, JSON.stringify({ addition: { bonnes: 2, exercices: 5 }, division: { bonnes: 2, exercices: 5 } }));
    fetch.mockImplementation(() =>
      reponseJson({
        niveaux: {},
        series: {
          addition: { niveau: 1, bonnes: 5, le: '2026-12-01T10:00:00.000Z' },
          division: { niveau: 1, bonnes: 5, le: '2026-12-03T10:00:00.000Z' },
          multiplication: { niveau: 1, bonnes: 4, le: '2026-12-03T10:00:00.000Z' },
        },
        totaux: {
          addition: { bonnes: 7, exercices: 10 },
          division: { bonnes: 2, exercices: 5 },
          multiplication: { bonnes: 4, exercices: 5 },
        },
      }),
    );
    const { series } = await synchroniserProgression();
    expect(series.addition.bonnes).toBe(5);
    expect(series.division.bonnes).toBe(5);
    expect(series.multiplication.bonnes).toBe(4);
    expect(series.soustraction).toBeNull();
  });

  it('synchroniserProgression : série jouée hors ligne → celle du navigateur, même avec une horloge en retard', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2000-01-01T10:00:00.000Z')); // horloge du navigateur très en retard
    try {
      await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 3 }); // hors ligne : reste en attente
      fetch.mockImplementation((_url, o) =>
        o?.method === 'PUT'
          ? Promise.reject(new TypeError('hors ligne'))
          : reponseJson({
              series: { addition: { niveau: 1, bonnes: 5, le: '2026-12-10T10:00:00.000Z' } },
              totaux: { addition: { bonnes: 5, exercices: 5 } },
            }),
      );
      const { series, totaux } = await synchroniserProgression();
      expect(series.addition).toMatchObject({ niveau: 1, bonnes: 3 });
      expect(totaux.addition).toEqual({ bonnes: 8, exercices: 10 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('synchroniserProgression : sauvegarde serveur en retard → la série du navigateur', async () => {
    localStorage.setItem(CLE_SERIES, JSON.stringify({ addition: { niveau: 2, bonnes: 1, le: '2000-01-01T10:00:00.000Z' } }));
    localStorage.setItem(CLE_TOTAUX, JSON.stringify({ addition: { bonnes: 6, exercices: 15 } }));
    fetch.mockImplementation(() =>
      reponseJson({
        series: { addition: { niveau: 1, bonnes: 5, le: '2026-12-10T10:00:00.000Z' } },
        totaux: { addition: { bonnes: 5, exercices: 5 } },
      }),
    );
    const { series } = await synchroniserProgression();
    expect(series.addition).toMatchObject({ niveau: 2, bonnes: 1 });
  });
});

describe('File des envois (séries jamais perdues côté serveur)', () => {
  const corpsPut = () => fetch.mock.calls.filter(([, o]) => o?.method === 'PUT').map(([, o]) => JSON.parse(o.body));

  it('hors ligne : les séries restent en attente puis sont renvoyées dans l’ordre au retour du réseau', async () => {
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 2 });
    await enregistrerNiveau('addition', 2, { niveau: 1, bonnes: 5 });
    expect(envoisEnAttente()).toHaveLength(2);

    fetch.mockClear();
    fetch.mockImplementation((_url, o) =>
      o?.method === 'PUT' ? reponseJson({ niveau: 2 }) : reponseJson({ totaux: { addition: { bonnes: 7, exercices: 10 } } }),
    );
    const { totaux } = await synchroniserProgression();
    expect(corpsPut().map((c) => c.serie.bonnes)).toEqual([2, 5]);
    expect(new Set(corpsPut().map((c) => c.serie.id)).size).toBe(2);
    expect(envoisEnAttente()).toEqual([]);
    expect(totaux.addition).toEqual({ bonnes: 7, exercices: 10 });
  });

  it('serveur indisponible (5xx) : l’envoi reste en attente ; refus 4xx : abandonné', async () => {
    fetch.mockImplementation(() => reponseJson({ erreur: 'x' }, 503));
    await enregistrerNiveau('division', 1, { niveau: 1, bonnes: 3 });
    expect(envoisEnAttente()).toHaveLength(1);
    fetch.mockImplementation(() => reponseJson({ erreur: 'x' }, 400));
    await enregistrerNiveau('division', 1, { niveau: 1, bonnes: 3 });
    expect(envoisEnAttente()).toEqual([]);
  });

  it.each([408, 429, 500, 502, 503])('échec transitoire %i : la série reste en file puis part au retour du serveur', async (statut) => {
    fetch.mockImplementation(() => reponseJson({ erreur: 'x' }, statut));
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 4 });
    expect(envoisEnAttente()).toHaveLength(1);
    fetch.mockClear();
    fetch.mockImplementation(() => reponseJson({}));
    await envoyerEnAttente();
    expect(corpsPut()).toEqual([{ niveau: 1, serie: { niveau: 1, bonnes: 4, id: expect.any(String) } }]);
    expect(envoisEnAttente()).toEqual([]);
  });

  it.each([400, 404, 413])('refus définitif %i : l’envoi est retiré (pas de renvoi sans fin)', async (statut) => {
    fetch.mockImplementation(() => reponseJson({ erreur: 'x' }, statut));
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 4 });
    expect(envoisEnAttente()).toEqual([]);
  });

  it('cumul exact : serveur + séries en attente (jamais le plus grand des deux seulement)', async () => {
    // une série jouée sur le serveur seul n'est pas connue ici, une série jouée ici n'est pas encore arrivée
    localStorage.setItem(CLE_ENVOIS, JSON.stringify([{ id: '11111111-2222-4333-8444-555555555555', operation: 'addition', niveau: 1, serie: { niveau: 1, bonnes: 4 } }]));
    localStorage.setItem('maths-en-jouant.totaux', JSON.stringify({ addition: { bonnes: 9, exercices: 10 } }));
    fetch.mockImplementation((_url, o) =>
      o?.method === 'PUT'
        ? Promise.reject(new Error('hors ligne'))
        : reponseJson({ totaux: { addition: { bonnes: 6, exercices: 10 } } }),
    );
    const { totaux } = await synchroniserProgression();
    expect(totaux.addition).toEqual({ bonnes: 10, exercices: 15 });
    expect(totauxLocaux().addition).toEqual({ bonnes: 10, exercices: 15 });
  });

  it('file illisible ou entrées invalides : ignorées', () => {
    localStorage.setItem(CLE_ENVOIS, 'pas du json');
    expect(envoisEnAttente()).toEqual([]);
    localStorage.setItem(CLE_ENVOIS, JSON.stringify([{ id: 'x', operation: 'addition', niveau: 1 }, { id: '11111111-2222-4333-8444-555555555555', operation: 'racine', niveau: 1 }]));
    expect(envoisEnAttente()).toEqual([]);
  });
});
