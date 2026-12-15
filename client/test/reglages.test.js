import { describe, expect, it } from 'vitest';
import {
  TOUTES_OPERATIONS,
  basculerOperation,
  choixSynchronisation,
  operationsActivesValides,
  peutDesactiver,
} from '../src/logique/reglages.js';
import { additionnerTotaux, fusionnerTotaux, tauxReussite } from '../src/logique/progression.js';
import {
  CLE_CLE_PARENT,
  CLE_REGLAGES,
  enregistrerOperationsActives,
  obtenirCleParent,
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

  it('fusion exacte : cumul du serveur + séries en attente', () => {
    expect(additionnerTotaux({ bonnes: 3, exercices: 5 }, { bonnes: 4, exercices: 5 })).toEqual({ bonnes: 7, exercices: 10 });
    // le serveur a 8/10, 1 série (4/5) n'est pas encore arrivée : 12/15 (et non le plus grand des deux)
    expect(fusionnerTotaux({ bonnes: 7, exercices: 10 }, { bonnes: 8, exercices: 10 }, { bonnes: 4, exercices: 5 })).toEqual({
      bonnes: 12,
      exercices: 15,
    });
    expect(fusionnerTotaux({ bonnes: 3, exercices: 5 }, { bonnes: 8, exercices: 10 }, { bonnes: 0, exercices: 0 })).toEqual({
      bonnes: 8,
      exercices: 10,
    });
    // sauvegarde serveur perdue : le navigateur, plus complet, est conservé
    expect(fusionnerTotaux({ bonnes: 8, exercices: 15 }, { bonnes: 0, exercices: 0 }, null)).toEqual({ bonnes: 8, exercices: 15 });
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

  it('enregistre localement et envoie à l’API (chemin relatif), signé par la clé parent', async () => {
    fetch.mockImplementation(() => reponseJson({ operationsActives: ['addition', 'division'], version: 1 }));
    expect(await enregistrerOperationsActives(['division', 'addition'])).toEqual(['addition', 'division']);
    expect(operationsActivesLocales()).toEqual(['addition', 'division']);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe(`/api/profils/${obtenirProfil()}/reglages`);
    expect(options.method).toBe('PUT');
    expect(JSON.parse(options.body)).toEqual({ operationsActives: ['addition', 'division'], sons: true });
    expect(options.headers['X-Cle-Parent']).toBe(obtenirCleParent());
    expect(JSON.parse(localStorage.getItem(CLE_REGLAGES))).toEqual({ operationsActives: ['addition', 'division'], sons: true, version: 1, enAttente: false });
  });

  it('clé parent : 64 caractères hexadécimaux aléatoires, gardée dans le navigateur', () => {
    const cle = obtenirCleParent();
    expect(cle).toMatch(/^[0-9a-f]{64}$/);
    expect(obtenirCleParent()).toBe(cle);
    localStorage.setItem(CLE_CLE_PARENT, 'abc');
    expect(obtenirCleParent()).not.toBe('abc');
  });

  it('hors ligne : le réglage local s’applique', async () => {
    await enregistrerOperationsActives(['multiplication']);
    expect(await synchroniserReglages()).toEqual(['multiplication']);
  });

  it('synchronisation par version du serveur, jamais par les horloges', async () => {
    // date locale « dans le futur » (horloge déréglée) : sans effet, seule la version compte
    localStorage.setItem(CLE_REGLAGES, JSON.stringify({ operationsActives: ['addition'], version: 2, enAttente: false, le: '2099-01-01T00:00:00.000Z' }));
    fetch.mockImplementation(() => reponseJson({ operationsActives: ['division'], version: 3, le: '2000-01-01T00:00:00.000Z' }));
    expect(await synchroniserReglages()).toEqual(['division']);
    // même version : rien ne change
    fetch.mockImplementation(() => reponseJson({ operationsActives: ['addition'], version: 3, le: '2099-01-01T00:00:00.000Z' }));
    expect(await synchroniserReglages()).toEqual(['division']);
  });

  it('changement fait hors ligne : renvoyé à la synchronisation suivante, puis la version du serveur est retenue', async () => {
    await enregistrerOperationsActives(['multiplication']);
    expect(JSON.parse(localStorage.getItem(CLE_REGLAGES)).enAttente).toBe(true);
    fetch.mockClear();
    fetch.mockImplementation(() => reponseJson({ operationsActives: ['multiplication'], version: 5 }));
    expect(await synchroniserReglages()).toEqual(['multiplication']);
    expect(fetch.mock.calls.filter(([, o]) => o?.method === 'PUT')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(CLE_REGLAGES))).toEqual({ operationsActives: ['multiplication'], sons: true, version: 5, enAttente: false });
  });

  it.each([408, 429, 503])('échec transitoire %i : le changement reste en attente', async (statut) => {
    fetch.mockImplementation(() => reponseJson({ erreur: 'x' }, statut));
    await enregistrerOperationsActives(['division']);
    expect(JSON.parse(localStorage.getItem(CLE_REGLAGES)).enAttente).toBe(true);
  });

  it('profil approprié par une autre clé (403) : nouveau profil, le changement reste en attente et part vers lui', async () => {
    const ancien = obtenirProfil();
    fetch.mockImplementation((url, o) =>
      url.includes(ancien) ? reponseJson({ erreur: 'x' }, 403) : reponseJson({ operationsActives: o?.method === 'PUT' ? ['division'] : TOUTES_OPERATIONS, version: 1 }),
    );
    await enregistrerOperationsActives(['division']);
    expect(JSON.parse(localStorage.getItem(CLE_REGLAGES)).enAttente).toBe(true);
    const nouveau = obtenirProfil();
    expect(nouveau).not.toBe(ancien);
    expect(await synchroniserReglages()).toEqual(['division']);
    const put = fetch.mock.calls.filter(([url, o]) => o?.method === 'PUT' && url.includes(nouveau));
    expect(put).toHaveLength(1);
    expect(put[0][1].headers['X-Cle-Parent']).toBe(obtenirCleParent());
    expect(JSON.parse(localStorage.getItem(CLE_REGLAGES))).toMatchObject({ enAttente: false, version: 1 });
  });

  it('lecture des réglages signée par la clé du profil', async () => {
    fetch.mockImplementation(() => reponseJson({ operationsActives: TOUTES_OPERATIONS, version: 0 }));
    await synchroniserReglages();
    const [url, options] = fetch.mock.calls[0];
    expect(url).toContain(`/profils/${obtenirProfil()}/reglages`);
    expect(options.headers['X-Cle-Parent']).toMatch(/^[0-9a-f]{64}$/);
  });

  it('logique : choixSynchronisation', () => {
    expect(choixSynchronisation(null, 0)).toBe('local');
    expect(choixSynchronisation(null, 1)).toBe('serveur');
    expect(choixSynchronisation({ version: 1, enAttente: true }, 9)).toBe('envoyer');
    expect(choixSynchronisation({ version: 1, enAttente: false }, 2)).toBe('serveur');
    expect(choixSynchronisation({ version: 3, enAttente: false }, 0)).toBe('envoyer'); // sauvegarde serveur perdue
    expect(choixSynchronisation({ version: 2, enAttente: false }, 2)).toBe('local');
  });
});
