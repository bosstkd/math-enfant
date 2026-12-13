import { describe, expect, it } from 'vitest';
import { TOUTES_OPERATIONS, basculerOperation, operationsActivesValides, peutDesactiver } from '../src/logique/reglages.js';
import { tauxReussite, totauxLesPlusAvances } from '../src/logique/progression.js';
import {
  CLE_REGLAGES,
  enregistrerOperationsActives,
  operationsActivesLocales,
  synchroniserReglages,
} from '../src/services/reglages.js';
import { CLE_TOTAUX, enregistrerNiveau, obtenirProfil, synchroniserProgression, totauxLocaux } from '../src/services/progression.js';

const reponseJson = (corps, status = 200) => Promise.resolve(new Response(JSON.stringify(corps), { status }));

describe('Opérations actives (logique)', () => {
  it('liste illisible ou vide → toutes ; inconnues et doublons retirés, ordre canonique', () => {
    expect(operationsActivesValides(undefined)).toEqual(TOUTES_OPERATIONS);
    expect(operationsActivesValides([])).toEqual(TOUTES_OPERATIONS);
    expect(operationsActivesValides(['racine'])).toEqual(TOUTES_OPERATIONS);
    expect(operationsActivesValides(['division', 'addition', 'addition', 'racine'])).toEqual(['addition', 'division']);
  });

  it('désactiver puis réactiver une opération', () => {
    const sans = basculerOperation(TOUTES_OPERATIONS, 'soustraction');
    expect(sans).toEqual(['addition', 'multiplication', 'division']);
    expect(basculerOperation(sans, 'soustraction')).toEqual(TOUTES_OPERATIONS);
  });

  it('au moins une opération reste toujours active', () => {
    expect(basculerOperation(['division'], 'division')).toEqual(['division']);
    expect(peutDesactiver(['division'], 'division')).toBe(false);
    expect(peutDesactiver(['division'], 'addition')).toBe(true);
    expect(peutDesactiver(['addition', 'division'], 'division')).toBe(true);
  });
});

describe('Taux de bonnes réponses', () => {
  it('pourcentage arrondi, null si rien joué', () => {
    expect(tauxReussite({ bonnes: 0, exercices: 0 })).toBeNull();
    expect(tauxReussite({ bonnes: 7, exercices: 10 })).toBe(70);
    expect(tauxReussite({ bonnes: 2, exercices: 3 })).toBe(67);
    expect(tauxReussite({ bonnes: 9, exercices: 5 })).toBeNull(); // incohérent
  });

  it('fusion : le cumul le plus avancé l’emporte', () => {
    expect(totauxLesPlusAvances({ bonnes: 3, exercices: 5 }, { bonnes: 8, exercices: 10 })).toEqual({ bonnes: 8, exercices: 10 });
    expect(totauxLesPlusAvances({ bonnes: 8, exercices: 15 }, { bonnes: 8, exercices: 10 })).toEqual({ bonnes: 8, exercices: 15 });
  });
});

describe('Cumul des réponses (service)', () => {
  it('chaque série jouée ajoute 5 calculs et ses bonnes réponses', async () => {
    await enregistrerNiveau('addition', 1, { niveau: 1, bonnes: 2 });
    await enregistrerNiveau('addition', 2, { niveau: 1, bonnes: 5 });
    await enregistrerNiveau('addition', 2); // sans série : pas de cumul
    expect(totauxLocaux().addition).toEqual({ bonnes: 7, exercices: 10 });
    expect(totauxLocaux().division).toEqual({ bonnes: 0, exercices: 0 });
  });

  it('synchronisation : garde le cumul le plus avancé', async () => {
    localStorage.setItem(CLE_TOTAUX, JSON.stringify({ addition: { bonnes: 4, exercices: 5 }, division: { bonnes: 9, exercices: 20 } }));
    fetch.mockImplementation(() =>
      reponseJson({ totaux: { addition: { bonnes: 12, exercices: 15 }, division: { bonnes: 3, exercices: 5 } } }),
    );
    const { totaux } = await synchroniserProgression();
    expect(totaux.addition).toEqual({ bonnes: 12, exercices: 15 });
    expect(totaux.division).toEqual({ bonnes: 9, exercices: 20 });
  });
});

describe('Réglages (service)', () => {
  it('par défaut toutes les opérations sont actives', () => {
    expect(operationsActivesLocales()).toEqual(TOUTES_OPERATIONS);
    localStorage.setItem(CLE_REGLAGES, 'pas du json');
    expect(operationsActivesLocales()).toEqual(TOUTES_OPERATIONS);
  });

  it('enregistre localement et envoie à l’API (chemin relatif)', async () => {
    fetch.mockImplementation(() => reponseJson({}));
    expect(await enregistrerOperationsActives(['division', 'addition'])).toEqual(['addition', 'division']);
    expect(operationsActivesLocales()).toEqual(['addition', 'division']);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe(`/api/profils/${obtenirProfil()}/reglages`);
    expect(options.method).toBe('PUT');
    expect(JSON.parse(options.body)).toEqual({ operationsActives: ['addition', 'division'] });
  });

  it('hors ligne : le réglage local s’applique', async () => {
    await enregistrerOperationsActives(['multiplication']);
    expect(await synchroniserReglages()).toEqual(['multiplication']);
  });

  it('synchronisation : les réglages les plus récents l’emportent', async () => {
    localStorage.setItem(CLE_REGLAGES, JSON.stringify({ operationsActives: ['addition'], le: '2026-12-05T10:00:00.000Z' }));
    fetch.mockImplementation(() => reponseJson({ operationsActives: ['division'], le: '2026-12-01T10:00:00.000Z' }));
    expect(await synchroniserReglages()).toEqual(['addition']);
    fetch.mockImplementation(() => reponseJson({ operationsActives: ['division'], le: '2026-12-09T10:00:00.000Z' }));
    expect(await synchroniserReglages()).toEqual(['division']);
    // serveur sans réglage (le null) : rien ne change
    fetch.mockImplementation(() => reponseJson({ operationsActives: TOUTES_OPERATIONS, le: null }));
    expect(await synchroniserReglages()).toEqual(['division']);
  });
});
