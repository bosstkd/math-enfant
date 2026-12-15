import { profilDepuisCle } from '../../partage/profil.js';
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
  CLE_CLE_PARENT,
  ENVOIS_MAX,
  obtenirCleParent,
  renouvelerProfil,
} from '../src/services/progression.js';
import { additionnerTotaux, totauxEnvoi } from '../src/logique/progression.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const reponseJson = (corps, status = 200) => Promise.resolve(new Response(JSON.stringify(corps), { status }));

describe('Profil anonyme', () => {
  it('génère un identifiant (UUID) dérivé de la clé du profil, sans nom, et le réutilise', () => {
    const id = obtenirProfil();
    expect(id).toMatch(UUID);
    expect(id).toBe(profilDepuisCle(obtenirCleParent()));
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
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      niveau: 2,
      serie: { niveau: 1, bonnes: 4, id: expect.stringMatching(UUID), numero: 1, le: expect.any(String) },
    });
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
    expect(corpsPut()).toEqual([{ niveau: 1, serie: { niveau: 1, bonnes: 4, id: expect.any(String), numero: 1, le: expect.any(String) } }]);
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

describe('Clé du profil (en-tête X-Cle-Parent) et profil approprié par un tiers', () => {
  const entetes = () => fetch.mock.calls.map(([, o]) => o?.headers?.['X-Cle-Parent']);

  it('lecture et envoi de la progression signés par la même clé du profil', async () => {
    fetch.mockImplementation(() => reponseJson({}));
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 2 });
    await synchroniserProgression();
    expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(new Set(entetes())).toEqual(new Set([obtenirCleParent()]));
    expect(localStorage.getItem(CLE_CLE_PARENT)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('ancien profil (UUID aléatoire non réservé) refusé (403) : profil dérivé de la même clé, la série part vers lui sans être perdue', async () => {
    const ancien = '0b5f0e2c-8a5d-4c3e-9f1a-2b3c4d5e6f70';
    localStorage.setItem(CLE_PROFIL, ancien);
    fetch.mockImplementation((url) => (url.includes(ancien) ? reponseJson({ erreur: 'x' }, 403) : reponseJson({ niveau: 1 })));
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 3 });
    const nouveau = obtenirProfil();
    expect(nouveau).toBe(profilDepuisCle(obtenirCleParent()));
    const urls = fetch.mock.calls.map(([url]) => url);
    expect(urls).toEqual([expect.stringContaining(ancien), expect.stringContaining(nouveau)]);
    expect(envoisEnAttente()).toEqual([]);
    expect(new Set(entetes()).size).toBe(1);
  });

  it('profil dérivé refusé (clé réservée ailleurs) : nouvelle clé et profil dérivé d’elle, rien de perdu', async () => {
    const ancien = obtenirProfil();
    const ancienneCle = obtenirCleParent();
    fetch.mockImplementation((url) => (url.includes(ancien) ? reponseJson({ erreur: 'x' }, 403) : reponseJson({ niveau: 1 })));
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 3 });
    const nouveau = obtenirProfil();
    expect(nouveau).not.toBe(ancien);
    expect(obtenirCleParent()).not.toBe(ancienneCle);
    expect(nouveau).toBe(profilDepuisCle(obtenirCleParent()));
    expect(envoisEnAttente()).toEqual([]);
  });

  it('403 répété : un seul changement de profil par passage, la série reste en attente', async () => {
    fetch.mockImplementation(() => reponseJson({ erreur: 'x' }, 403));
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 3 });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(envoisEnAttente()).toHaveLength(1);
  });

  it('renouvelerProfil : sans effet si le profil a déjà changé (réponses 403 simultanées)', () => {
    const ancien = obtenirProfil();
    const nouveau = renouvelerProfil(ancien);
    expect(nouveau).not.toBe(ancien);
    expect(renouvelerProfil(ancien)).toBe(nouveau);
    expect(obtenirProfil()).toBe(nouveau);
  });
});

describe('Numéro et date de jeu des séries ; file bornée sans perte', () => {
  it('chaque série reçoit un numéro croissant et la date où elle a été jouée', async () => {
    fetch.mockImplementation(() => Promise.reject(new Error('hors ligne')));
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T09:00:00.000Z'));
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 2 });
    vi.setSystemTime(new Date('2026-12-02T09:00:00.000Z'));
    await enregistrerNiveau('division', 1, { niveau: 1, bonnes: 3 });
    await enregistrerNiveau('addition', 1); // sans série : pas de numéro
    vi.useRealTimers();
    expect(envoisEnAttente().map((e) => e.serie?.numero)).toEqual([1, 2, undefined]);
    // envoyées plus tard (retour du réseau) : la date de jeu part avec la série
    fetch.mockClear();
    fetch.mockImplementation(() => reponseJson({}));
    await envoyerEnAttente();
    const series = fetch.mock.calls.filter(([, o]) => o?.method === 'PUT').map(([, o]) => JSON.parse(o.body).serie);
    expect(series.map((s) => s?.le)).toEqual(['2026-12-01T09:00:00.000Z', '2026-12-02T09:00:00.000Z', undefined]);
    expect(series.map((s) => s?.numero)).toEqual([1, 2, undefined]);
  });

  it(`plus de ${ENVOIS_MAX} séries hors ligne : file bornée, aucun calcul perdu, regroupement envoyé dans « cumul »`, async () => {
    fetch.mockImplementation(() => Promise.reject(new Error('hors ligne')));
    for (let i = 0; i < ENVOIS_MAX + 20; i += 1) {
      await enregistrerNiveau(i % 2 ? 'addition' : 'division', 1, { niveau: 1, bonnes: i % 6 === 0 ? 5 : 1 });
    }
    const file = envoisEnAttente();
    expect(file).toHaveLength(ENVOIS_MAX);
    const somme = (op) =>
      file.filter((e) => e.operation === op).reduce((t, e) => additionnerTotaux(t, totauxEnvoi(e)), { bonnes: 0, exercices: 0 });
    expect(additionnerTotaux(somme('addition'), somme('division'))).toEqual(
      additionnerTotaux(totauxLocaux().addition, totauxLocaux().division),
    );
    expect(somme('addition').exercices + somme('division').exercices).toBe(5 * (ENVOIS_MAX + 20));

    fetch.mockClear();
    fetch.mockImplementation(() => reponseJson({}));
    await envoyerEnAttente();
    const corps = fetch.mock.calls.filter(([, o]) => o?.method === 'PUT').map(([, o]) => JSON.parse(o.body));
    const envoye = corps.reduce((t, c) => additionnerTotaux(t, { bonnes: c.serie.bonnes + (c.serie.cumul?.bonnes ?? 0), exercices: 5 + (c.serie.cumul?.exercices ?? 0) }), { bonnes: 0, exercices: 0 });
    expect(envoye.exercices).toBe(5 * (ENVOIS_MAX + 20));
    // séries réussies (5/5, division) regroupées : leur niveau part dans « niveauxReussis » (montée rejouée par le serveur)
    const premierDivision = corps.find((_c, k) => fetch.mock.calls.filter(([, o]) => o?.method === 'PUT')[k][0].endsWith('division'));
    expect(premierDivision.serie.niveauxReussis).toEqual([1]);
    expect(corps.filter((c) => c.serie.niveauxReussis).every((c) => c.serie.cumul)).toBe(true);
    // numéros toujours croissants par notion (le serveur ignore un numéro déjà reçu)
    for (const op of ['addition', 'division']) {
      const numeros = corps.filter((_c, k) => fetch.mock.calls.filter(([, o]) => o?.method === 'PUT')[k][0].endsWith(op)).map((c) => c.serie.numero);
      expect(numeros).toEqual([...numeros].sort((a, b) => a - b));
    }
  });
});
