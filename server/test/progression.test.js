import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerApp } from '../src/app.js';
import {
  COLLECTION,
  creerDepotMemoire,
  creerDepotMongo,
  niveauRetenu,
  niveauxParOperation,
  progressionParOperation,
  dateSerie,
  serieValide,
} from '../src/progression.js';

const PROFIL = '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';
const AUTRE = '0a1b2c3d-4e5f-4a6b-9c8d-7e6f5a4b3c2d';
const DEFAUT = { addition: 1, soustraction: 1, multiplication: 1, division: 1, dizaines: 1 };
const SANS_SERIE = { addition: null, soustraction: null, multiplication: null, division: null, dizaines: null };
const ZERO = { bonnes: 0, exercices: 0 };
const SANS_TOTAUX = { addition: ZERO, soustraction: ZERO, multiplication: ZERO, division: ZERO, dizaines: ZERO };

let serveur;
async function demarrer(options) {
  serveur = creerApp(options).listen(0);
  await new Promise((r) => serveur.once('listening', r));
  return `http://127.0.0.1:${serveur.address().port}`;
}
afterEach(() => serveur?.close());

// Clé du profil (en-tête X-Cle-Parent) exigée par la progression : la même pour tous les appels de ces tests.
const CLE = 'c'.repeat(64);
const lire = (url, cle = CLE) => fetch(url, { headers: cle ? { 'X-Cle-Parent': cle } : {} });
const put = (url, corps, cle = CLE) =>
  fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...(cle ? { 'X-Cle-Parent': cle } : {}) }, body: typeof corps === 'string' ? corps : JSON.stringify(corps) });

// Monte une opération jusqu'au niveau voulu par des séries réussies (5/5), comme le ferait le client.
async function monter(url, profil, operation, cible) {
  for (let n = 1; n < cible; n++) {
    await put(`${url}/api/profils/${profil}/progression/${operation}`, { niveau: n + 1, serie: { niveau: n, bonnes: 5 } });
  }
}

describe('API de progression', () => {
  it('profil inconnu : niveau 1 partout', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    const rep = await lire(`${url}/api/profils/${PROFIL}/progression`);
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ profilId: PROFIL, niveaux: DEFAUT, series: SANS_SERIE, totaux: SANS_TOTAUX });
  });

  it('enregistre le niveau par profil et par opération, puis le retrouve', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2, serie: { niveau: 1, bonnes: 4 } });
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ profilId: PROFIL, operation: 'addition', niveau: 2 });
    await monter(url, PROFIL, 'division', 3);

    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.niveaux).toEqual({ ...DEFAUT, addition: 2, division: 3 });
    const autre = await (await lire(`${url}/api/profils/${AUTRE}/progression`)).json();
    expect(autre.niveaux).toEqual(DEFAUT);
  });

  it('notion « Dizaines et unités » : progression enregistrée comme une opération', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/api/profils/${PROFIL}/progression/dizaines`, { niveau: 2, serie: { niveau: 1, bonnes: 5 } });
    expect(rep.status).toBe(200);
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.niveaux.dizaines).toBe(2);
    expect(lu.series.dizaines).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(lu.totaux.dizaines).toEqual({ bonnes: 5, exercices: 5 });
  });

  it('jamais de rétrogradation : un niveau plus bas est ignoré', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    await monter(url, PROFIL, 'soustraction', 3);
    const rep = await put(`${url}/api/profils/${PROFIL}/progression/soustraction`, { niveau: 1, serie: { niveau: 1, bonnes: 0 } });
    expect((await rep.json()).niveau).toBe(3);
  });

  it('règle de niveau revérifiée : un niveau non justifié par une série réussie est ignoré', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const niveauApres = async (corps) => (await (await put(`${url}/api/profils/${PROFIL}/progression/addition`, corps)).json()).niveau;
    expect(await niveauApres({ niveau: 3 })).toBe(1); // sans série
    expect(await niveauApres({ niveau: 3, serie: { niveau: 1, bonnes: 3 } })).toBe(1); // 3/5 : on reste
    expect(await niveauApres({ niveau: 3, serie: { niveau: 3, bonnes: 5 } })).toBe(1); // niveau pas encore atteint
    expect(await niveauApres({ niveau: 3, serie: { niveau: 1, bonnes: 5 } })).toBe(2); // un seul niveau par série
    expect(await niveauApres({ niveau: 2, serie: { niveau: 2, bonnes: 5 } })).toBe(2); // plafonné par le niveau envoyé
    expect(await niveauApres({ niveau: 3, serie: { niveau: 2, bonnes: 4 } })).toBe(3);
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.niveaux.addition).toBe(3);
    expect(lu.totaux.addition).toEqual({ bonnes: 22, exercices: 25 }); // les séries restent toutes comptées
  });

  it.each([
    ['profil invalide', 'pas-un-uuid', 'addition', { niveau: 2 }],
    ['opération inconnue', PROFIL, 'racine', { niveau: 2 }],
    ['niveau trop haut', PROFIL, 'addition', { niveau: 4 }],
    ['niveau nul', PROFIL, 'addition', { niveau: 0 }],
    ['niveau non entier', PROFIL, 'addition', { niveau: 1.5 }],
    ['niveau en texte', PROFIL, 'addition', { niveau: '2' }],
    ['niveau absent', PROFIL, 'addition', {}],
    ['JSON illisible', PROFIL, 'addition', '{niveau'],
    ['série non objet', PROFIL, 'addition', { niveau: 2, serie: 4 }],
    ['série : bonnes > 5', PROFIL, 'addition', { niveau: 2, serie: { niveau: 1, bonnes: 6 } }],
    ['série : bonnes négatives', PROFIL, 'addition', { niveau: 2, serie: { niveau: 1, bonnes: -1 } }],
    ['série : niveau absent', PROFIL, 'addition', { niveau: 2, serie: { bonnes: 4 } }],
  ])('PUT refusé (400) : %s', async (_cas, profil, operation, corps) => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    const rep = await put(`${url}/api/profils/${profil}/progression/${operation}`, corps);
    expect(rep.status).toBe(400);
    expect((await rep.json()).erreur).toBeTruthy();
  });

  it('lecture de la progression : dernière série de chaque opération (la plus récente fait foi)', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2, serie: { niveau: 1, bonnes: 4 } });
    expect(rep.status).toBe(200);
    await put(`${url}/api/profils/${PROFIL}/progression/division`, { niveau: 1, serie: { niveau: 1, bonnes: 5 } });
    // la dernière série compte : 5/5 puis 3/5 → 3/5 renvoyée
    await put(`${url}/api/profils/${PROFIL}/progression/division`, { niveau: 1, serie: { niveau: 1, bonnes: 3 } });

    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.niveaux).toEqual({ ...DEFAUT, addition: 2 });
    expect(lu.series.addition).toMatchObject({ niveau: 1, bonnes: 4 });
    expect(Number.isNaN(Date.parse(lu.series.addition.le))).toBe(false);
    expect(lu.series.division).toMatchObject({ niveau: 1, bonnes: 3 });
    expect(lu.series.soustraction).toBeNull();
    // aucun classement, aucune donnée d'un autre profil
    expect(Object.keys(lu).sort()).toEqual(['niveaux', 'profilId', 'series', 'totaux']);
  });

  it('cumule les réponses de toutes les séries (taux de bonnes réponses du mode parent)', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 2 } });
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2, serie: { niveau: 1, bonnes: 5 } });
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2 }); // sans série : pas de cumul
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.totaux).toEqual({ ...SANS_TOTAUX, addition: { bonnes: 7, exercices: 10 } });
  });

  it('série renvoyée (même id) : comptée une seule fois ; id illisible refusé', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const ID = '11111111-2222-4333-8444-555555555555';
    const route = `${url}/api/profils/${PROFIL}/progression/addition`;
    expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 3, id: ID } })).status).toBe(200);
    expect((await put(route, { niveau: 2, serie: { niveau: 1, bonnes: 3, id: ID } })).status).toBe(200); // renvoi
    expect((await put(route, { niveau: 2, serie: { niveau: 1, bonnes: 4, id: '11111111-2222-4333-8444-666666666666' } })).status).toBe(200);
    expect((await put(route, { niveau: 2, serie: { niveau: 1, bonnes: 4, id: 'x' } })).status).toBe(400);
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.totaux.addition).toEqual({ bonnes: 7, exercices: 10 });
    expect(lu.niveaux.addition).toBe(2);
    expect(JSON.stringify(lu)).not.toContain('idsSeries');
  });

  it('PUT sans série : la dernière série connue est conservée', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 2 } });
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2 });
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.series.addition.bonnes).toBe(2);
    expect(lu.niveaux.addition).toBe(1); // sans série réussie, le niveau n'est pas relevé
  });

  it('GET refusé (400) pour un identifiant de profil invalide', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    expect((await lire(`${url}/api/profils/Lea/progression`)).status).toBe(400);
  });

  it('base indisponible : 503', async () => {
    const url = await demarrer();
    expect((await lire(`${url}/api/profils/${PROFIL}/progression`)).status).toBe(503);
    expect((await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2 })).status).toBe(503);
  });

  it('erreur du dépôt : 500 sans détail technique', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const depot = { verifierCle: async () => true, lire: async () => { throw new Error('secret interne'); } };
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await lire(`${url}/api/profils/${PROFIL}/progression`);
    expect(rep.status).toBe(500);
    expect(await rep.text()).not.toContain('secret');
  });
});

describe('Modèle MongoDB de progression', () => {
  function fausseCollection(documents = [], existant = null) {
    return {
      createIndex: vi.fn(async () => 'index'),
      find: vi.fn(() => ({ toArray: async () => documents })),
      findOne: vi.fn(async () => existant),
      findOneAndUpdate: vi.fn(async (_filtre, maj) => ({ niveau: maj.$max.niveau })),
    };
  }
  const fausseBase = (collection) => ({ collection: vi.fn(() => collection) });

  it('collection « progressions » avec index unique (profil, opération)', async () => {
    const col = fausseCollection();
    const db = fausseBase(col);
    await creerDepotMongo(db).initialiser();
    expect(db.collection).toHaveBeenCalledWith(COLLECTION);
    expect(COLLECTION).toBe('progressions');
    expect(col.createIndex).toHaveBeenCalledWith({ profilId: 1, operation: 1 }, { unique: true });
  });

  it('enregistrer : lit le niveau enregistré puis upsert avec $max du niveau justifié', async () => {
    const col = fausseCollection([], { niveau: 2 });
    const niveau = await creerDepotMongo(fausseBase(col)).enregistrer(PROFIL, 'addition', 3);
    expect(niveau).toBe(2); // sans série : pas de montée
    expect(col.findOne.mock.calls[0][0]).toEqual({ profilId: PROFIL, operation: 'addition' });
    const [filtre, maj, options] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({ profilId: PROFIL, operation: 'addition' });
    expect(maj.$max).toEqual({ niveau: 2 });
    expect(maj.$set.misAJourLe).toBeInstanceOf(Date);
    expect(maj.$setOnInsert.creeLe).toBeInstanceOf(Date);
    expect(options).toEqual({ upsert: true, returnDocument: 'after' });
    expect(maj.$set.derniereSerie).toBeUndefined();
  });

  it('enregistrer avec série : $set de la dernière série datée', async () => {
    const col = fausseCollection();
    await creerDepotMongo(fausseBase(col)).enregistrer(PROFIL, 'addition', 2, { niveau: 1, bonnes: 4 });
    const [, maj] = col.findOneAndUpdate.mock.calls[0];
    expect(maj.$max).toEqual({ niveau: 2 });
    expect(maj.$set.derniereSerie).toMatchObject({ niveau: 1, bonnes: 4 });
    expect(maj.$set.derniereSerie.le).toBeInstanceOf(Date);
    expect(maj.$inc).toEqual({ 'totaux.bonnes': 4, 'totaux.exercices': 5 });
  });

  it('enregistrer avec série identifiée : filtre $ne + $push borné ; doublon → niveau seul', async () => {
    const col = fausseCollection();
    const ID = '11111111-2222-4333-8444-555555555555';
    const depot = creerDepotMongo(fausseBase(col));
    await depot.enregistrer(PROFIL, 'addition', 2, { niveau: 1, bonnes: 4, id: ID });
    const [filtre, maj] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({ profilId: PROFIL, operation: 'addition', idsSeries: { $ne: ID } });
    expect(maj.$push).toEqual({ idsSeries: { $each: [ID], $slice: -100 } });
    expect(maj.$inc).toEqual({ 'totaux.bonnes': 4, 'totaux.exercices': 5 });

    col.findOne.mockResolvedValue({ niveau: 2 });
    col.findOneAndUpdate.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));
    expect(await depot.enregistrer(PROFIL, 'addition', 3, { niveau: 2, bonnes: 4, id: ID })).toBe(3);
    const [filtre2, maj2] = col.findOneAndUpdate.mock.calls[2];
    expect(filtre2).toEqual({ profilId: PROFIL, operation: 'addition' });
    expect(maj2.$max).toEqual({ niveau: 3 });
    expect(maj2.$inc).toBeUndefined();
    expect(maj2.$set.derniereSerie).toBeUndefined();
  });

  it('enregistrer sans série : aucun cumul', async () => {
    const col = fausseCollection();
    await creerDepotMongo(fausseBase(col)).enregistrer(PROFIL, 'addition', 2);
    expect(col.findOneAndUpdate.mock.calls[0][1].$inc).toBeUndefined();
  });

  it('progressionParOperation : totaux valides gardés, incohérents ignorés', () => {
    const p = progressionParOperation([
      { operation: 'addition', niveau: 1, totaux: { bonnes: 7, exercices: 10 } },
      { operation: 'division', niveau: 1, totaux: { bonnes: 12, exercices: 10 } },
      { operation: 'soustraction', niveau: 1, totaux: { bonnes: -1, exercices: 5 } },
    ]);
    expect(p.totaux).toEqual({ ...SANS_TOTAUX, addition: { bonnes: 7, exercices: 10 } });
  });

  it('lire : niveaux du profil, 1 par défaut, valeurs invalides ignorées', async () => {
    const col = fausseCollection([
      { operation: 'addition', niveau: 3 },
      { operation: 'division', niveau: 7 },
      { operation: 'racine', niveau: 2 },
    ]);
    expect((await creerDepotMongo(fausseBase(col)).lire(PROFIL)).niveaux).toEqual({ ...DEFAUT, addition: 3 });
    expect(col.find.mock.calls[0][0]).toEqual({ profilId: PROFIL });
  });

  it('progressionParOperation : séries valides datées, séries invalides ignorées, aucune notion calculée', () => {
    const le = new Date('2026-12-01T10:00:00Z');
    const p = progressionParOperation([
      { operation: 'addition', niveau: 2, derniereSerie: { niveau: 1, bonnes: 5, le } },
      { operation: 'multiplication', niveau: 1, derniereSerie: { niveau: 1, bonnes: 9, le } },
    ]);
    expect(p.series.addition).toEqual({ niveau: 1, bonnes: 5, le: le.toISOString() });
    expect(p.series.multiplication).toBeNull();
    expect(p).not.toHaveProperty('notions');
  });

  it('règle « notion acquise » : une seule source, côté client (aucune copie serveur à garder alignée)', async () => {
    const serveur = await import('../src/progression.js');
    expect(serveur).not.toHaveProperty('etatNotion');
    expect(serveur).not.toHaveProperty('SEUIL_ACQUISE');
    const sources = readdirSync(new URL('../src/', import.meta.url))
      .filter((f) => f.endsWith('.js'))
      .map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'));
    for (const texte of sources) {
      expect(texte).not.toMatch(/'acquise'|'a-revoir'|'a-decouvrir'|SEUIL_ACQUISE/);
    }
  });

  it('niveauRetenu : seule une série ≥ 4/5 jouée au niveau atteint débloque le suivant', () => {
    expect(niveauRetenu(undefined, 3)).toBe(1);
    expect(niveauRetenu(1, 2, { niveau: 1, bonnes: 4 })).toBe(2);
    expect(niveauRetenu(1, 3, { niveau: 1, bonnes: 5 })).toBe(2);
    expect(niveauRetenu(1, 2, { niveau: 1, bonnes: 3 })).toBe(1);
    expect(niveauRetenu(1, 3, { niveau: 2, bonnes: 5 })).toBe(1);
    expect(niveauRetenu(2, 1, { niveau: 2, bonnes: 5 })).toBe(2);
    expect(niveauRetenu(3, 3, { niveau: 3, bonnes: 5 })).toBe(3);
    expect(niveauRetenu(3, 1)).toBe(3);
    expect(niveauRetenu(9, 3, { niveau: 1, bonnes: 5 })).toBe(2); // valeur stockée illisible → 1
  });

  it('niveauxParOperation : aucune donnée → niveau 1 partout', () => {
    expect(niveauxParOperation([])).toEqual(DEFAUT);
  });
});

describe('Anti-doublon exact et sans borne (numéro de série)', () => {
  it('API : une série renvoyée (numéro déjà reçu) n’est jamais recomptée, même après plus de 100 séries', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const route = `${url}/api/profils/${PROFIL}/progression/addition`;
    for (let numero = 1; numero <= 150; numero += 1) {
      expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 1, numero } })).status).toBe(200);
    }
    // renvoi tardif de la toute première série (réponse perdue) : ignoré malgré les 149 séries reçues depuis
    expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 1, numero: 1 } })).status).toBe(200);
    expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 1, numero: 150 } })).status).toBe(200);
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.totaux.addition).toEqual({ bonnes: 150, exercices: 750 });
    expect(JSON.stringify(lu)).not.toContain('dernierNumero');
  });

  it('numéro illisible refusé (400)', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    for (const numero of [0, -1, 1.5, '3', null]) {
      expect((await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 1, numero } })).status).toBe(400);
    }
  });

  it('cumul (séries regroupées par la file compactée) ajouté exactement aux totaux ; cumul incohérent refusé', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const route = `${url}/api/profils/${PROFIL}/progression/division`;
    expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 3, numero: 4, cumul: { bonnes: 6, exercices: 15 } } })).status).toBe(200);
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.totaux.division).toEqual({ bonnes: 9, exercices: 20 });
    expect(lu.series.division).toMatchObject({ niveau: 1, bonnes: 3 });
    for (const cumul of [{ bonnes: 6, exercices: 4 }, { bonnes: 7, exercices: 5 }, { bonnes: 0, exercices: 500005 }, null, 'x']) {
      expect((await put(route, { niveau: 1, serie: { niveau: 1, bonnes: 1, numero: 9, cumul } })).status).toBe(400);
    }
  });

  it('MongoDB : filtre dernierNumero $lt + $set, aucun tableau d’identifiants ; doublon → niveau seul', async () => {
    const col = {
      findOne: vi.fn(async () => null),
      findOneAndUpdate: vi.fn(async (_f, maj) => ({ niveau: maj.$max.niveau })),
    };
    const depot = creerDepotMongo({ collection: () => col });
    await depot.enregistrer(PROFIL, 'addition', 2, { niveau: 1, bonnes: 4, numero: 7, cumul: { bonnes: 2, exercices: 5 } });
    const [filtre, maj] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({
      profilId: PROFIL,
      operation: 'addition',
      $or: [{ dernierNumero: { $exists: false } }, { dernierNumero: { $lt: 7 } }],
    });
    expect(maj.$set.dernierNumero).toBe(7);
    expect(maj.$push).toBeUndefined();
    expect(maj.$inc).toEqual({ 'totaux.bonnes': 6, 'totaux.exercices': 10 });

    col.findOneAndUpdate.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));
    expect(await depot.enregistrer(PROFIL, 'addition', 2, { niveau: 1, bonnes: 4, numero: 7 })).toBe(2);
    expect(col.findOneAndUpdate.mock.calls[2][1].$inc).toBeUndefined();
  });
});

describe('Date de la série : celle où elle a été jouée', () => {
  it('API : une série envoyée en retard garde sa date de jeu', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const jouee = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 2, numero: 1, le: jouee } });
    const lu = await (await lire(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.series.addition.le).toBe(jouee);
    expect((await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 2, le: 'hier' } })).status).toBe(400);
  });

  it('dateSerie : date de jeu gardée ; absente, illisible ou dans le futur → date de réception', () => {
    const maintenant = new Date('2026-12-13T12:00:00.000Z');
    expect(dateSerie('2026-12-10T08:00:00.000Z', maintenant).toISOString()).toBe('2026-12-10T08:00:00.000Z');
    expect(dateSerie(undefined, maintenant)).toBe(maintenant);
    expect(dateSerie('n’importe quoi', maintenant)).toBe(maintenant);
    expect(dateSerie('2027-01-01T00:00:00.000Z', maintenant)).toBe(maintenant);
    // légère avance d'horloge (≤ 5 min) : ramenée à la date de réception
    expect(dateSerie('2026-12-13T12:02:00.000Z', maintenant).toISOString()).toBe(maintenant.toISOString());
  });

  it('MongoDB : derniereSerie.le = date de jeu envoyée', async () => {
    const col = { findOne: vi.fn(async () => null), findOneAndUpdate: vi.fn(async (_f, maj) => ({ niveau: maj.$max.niveau })) };
    await creerDepotMongo({ collection: () => col }).enregistrer(PROFIL, 'addition', 1, { niveau: 1, bonnes: 1, le: '2026-12-01T09:00:00.000Z' });
    expect(col.findOneAndUpdate.mock.calls[0][1].$set.derniereSerie.le.toISOString()).toBe('2026-12-01T09:00:00.000Z');
  });

  it('serieValide : champs facultatifs numero, le, cumul', () => {
    expect(serieValide({ niveau: 1, bonnes: 3, numero: 2, le: '2026-12-01T09:00:00.000Z', cumul: { bonnes: 0, exercices: 5 } })).toBe(true);
    expect(serieValide({ niveau: 1, bonnes: 3, le: 12 })).toBe(false);
    expect(serieValide({ niveau: 1, bonnes: 3, cumul: { bonnes: 1, exercices: 3 } })).toBe(false);
  });
});

describe('Clé du profil : dépôts', () => {
  it('mémoire : la première empreinte reçue protège le profil', async () => {
    const depot = creerDepotMemoire();
    expect(await depot.verifierCle(PROFIL, 'e1')).toBe(true);
    expect(await depot.verifierCle(PROFIL, 'e1')).toBe(true);
    expect(await depot.verifierCle(PROFIL, 'e2')).toBe(false);
    expect(await depot.enregistrerReglages(PROFIL, ['addition'], 'e2')).toBeNull();
    expect(await depot.enregistrerReglages(PROFIL, ['addition'], 'e1')).toMatchObject({ version: 1 });
  });

  it('MongoDB : lecture puis appropriation atomique (upsert filtré) ; course perdue (E11000) → relecture', async () => {
    const col = {
      findOne: vi.fn(async () => null),
      findOneAndUpdate: vi.fn(async (_f, maj) => ({ empreinteCleParent: maj.$set.empreinteCleParent })),
    };
    const depot = creerDepotMongo({ collection: () => col });
    expect(await depot.verifierCle(PROFIL, 'e1')).toBe(true);
    const [filtre, maj, options] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({ profilId: PROFIL, empreinteCleParent: { $exists: false } });
    expect(maj.$set).toEqual({ empreinteCleParent: 'e1' });
    expect(maj).not.toHaveProperty('$inc'); // l'appropriation ne crée pas de version de réglages
    expect(options).toMatchObject({ upsert: true });

    col.findOne.mockResolvedValueOnce({ empreinteCleParent: 'e1' });
    expect(await depot.verifierCle(PROFIL, 'e2')).toBe(false);
    expect(col.findOneAndUpdate).toHaveBeenCalledTimes(1);

    col.findOneAndUpdate.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));
    col.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ empreinteCleParent: 'e3' });
    expect(await depot.verifierCle(PROFIL, 'e2')).toBe(false);
  });
});
