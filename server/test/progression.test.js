import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerApp } from '../src/app.js';
import { COLLECTION, creerDepotMemoire, creerDepotMongo, niveauxParOperation } from '../src/progression.js';

const PROFIL = '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';
const AUTRE = '0a1b2c3d-4e5f-4a6b-9c8d-7e6f5a4b3c2d';
const DEFAUT = { addition: 1, soustraction: 1, multiplication: 1, division: 1 };

let serveur;
async function demarrer(options) {
  serveur = creerApp(options).listen(0);
  await new Promise((r) => serveur.once('listening', r));
  return `http://127.0.0.1:${serveur.address().port}`;
}
afterEach(() => serveur?.close());

const put = (url, corps) =>
  fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: typeof corps === 'string' ? corps : JSON.stringify(corps) });

describe('API de progression', () => {
  it('profil inconnu : niveau 1 partout', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    const rep = await fetch(`${url}/api/profils/${PROFIL}/progression`);
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ profilId: PROFIL, niveaux: DEFAUT });
  });

  it('enregistre le niveau par profil et par opération, puis le retrouve', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2 });
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ profilId: PROFIL, operation: 'addition', niveau: 2 });
    await put(`${url}/api/profils/${PROFIL}/progression/division`, { niveau: 3 });

    const lu = await (await fetch(`${url}/api/profils/${PROFIL}/progression`)).json();
    expect(lu.niveaux).toEqual({ ...DEFAUT, addition: 2, division: 3 });
    const autre = await (await fetch(`${url}/api/profils/${AUTRE}/progression`)).json();
    expect(autre.niveaux).toEqual(DEFAUT);
  });

  it('jamais de rétrogradation : un niveau plus bas est ignoré', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    await put(`${url}/api/profils/${PROFIL}/progression/soustraction`, { niveau: 3 });
    const rep = await put(`${url}/api/profils/${PROFIL}/progression/soustraction`, { niveau: 1 });
    expect((await rep.json()).niveau).toBe(3);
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
  ])('PUT refusé (400) : %s', async (_cas, profil, operation, corps) => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    const rep = await put(`${url}/api/profils/${profil}/progression/${operation}`, corps);
    expect(rep.status).toBe(400);
    expect((await rep.json()).erreur).toBeTruthy();
  });

  it('GET refusé (400) pour un identifiant de profil invalide', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    expect((await fetch(`${url}/api/profils/Lea/progression`)).status).toBe(400);
  });

  it('base indisponible : 503', async () => {
    const url = await demarrer();
    expect((await fetch(`${url}/api/profils/${PROFIL}/progression`)).status).toBe(503);
    expect((await put(`${url}/api/profils/${PROFIL}/progression/addition`, { niveau: 2 })).status).toBe(503);
  });

  it('erreur du dépôt : 500 sans détail technique', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const depot = { lire: async () => { throw new Error('secret interne'); } };
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await fetch(`${url}/api/profils/${PROFIL}/progression`);
    expect(rep.status).toBe(500);
    expect(await rep.text()).not.toContain('secret');
  });
});

describe('Modèle MongoDB de progression', () => {
  function fausseCollection(documents = []) {
    return {
      createIndex: vi.fn(async () => 'index'),
      find: vi.fn(() => ({ toArray: async () => documents })),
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

  it('enregistrer : upsert avec $max (le niveau ne descend jamais)', async () => {
    const col = fausseCollection();
    const niveau = await creerDepotMongo(fausseBase(col)).enregistrer(PROFIL, 'addition', 2);
    expect(niveau).toBe(2);
    const [filtre, maj, options] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({ profilId: PROFIL, operation: 'addition' });
    expect(maj.$max).toEqual({ niveau: 2 });
    expect(maj.$set.misAJourLe).toBeInstanceOf(Date);
    expect(maj.$setOnInsert.creeLe).toBeInstanceOf(Date);
    expect(options).toEqual({ upsert: true, returnDocument: 'after' });
  });

  it('lire : niveaux du profil, 1 par défaut, valeurs invalides ignorées', async () => {
    const col = fausseCollection([
      { operation: 'addition', niveau: 3 },
      { operation: 'division', niveau: 7 },
      { operation: 'racine', niveau: 2 },
    ]);
    expect(await creerDepotMongo(fausseBase(col)).lire(PROFIL)).toEqual({ ...DEFAUT, addition: 3 });
    expect(col.find.mock.calls[0][0]).toEqual({ profilId: PROFIL });
  });

  it('niveauxParOperation : aucune donnée → niveau 1 partout', () => {
    expect(niveauxParOperation([])).toEqual(DEFAUT);
  });
});
