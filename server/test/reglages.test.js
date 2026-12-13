import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerApp } from '../src/app.js';
import { creerDepotMemoire, creerDepotMongo } from '../src/progression.js';
import { COLLECTION_REGLAGES, operationsActivesValides, reglagesDepuis } from '../src/reglages.js';

const PROFIL = '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';
const AUTRE = '0a1b2c3d-4e5f-4a6b-9c8d-7e6f5a4b3c2d';
const TOUTES = ['addition', 'soustraction', 'multiplication', 'division'];

let serveur;
async function demarrer(options) {
  serveur = creerApp(options).listen(0);
  await new Promise((r) => serveur.once('listening', r));
  return `http://127.0.0.1:${serveur.address().port}`;
}
afterEach(() => serveur?.close());

const put = (url, corps) =>
  fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: typeof corps === 'string' ? corps : JSON.stringify(corps) });

describe('API des réglages (opérations actives)', () => {
  it('par défaut : toutes les opérations sont actives', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    const rep = await fetch(`${url}/api/profils/${PROFIL}/reglages`);
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ profilId: PROFIL, operationsActives: TOUTES, le: null });
  });

  it('enregistre les opérations actives par profil, dans l’ordre des opérations', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/api/profils/${PROFIL}/reglages`, { operationsActives: ['division', 'addition'] });
    expect(rep.status).toBe(200);
    const corps = await rep.json();
    expect(corps.operationsActives).toEqual(['addition', 'division']);
    expect(Number.isNaN(Date.parse(corps.le))).toBe(false);

    const lu = await (await fetch(`${url}/api/profils/${PROFIL}/reglages`)).json();
    expect(lu.operationsActives).toEqual(['addition', 'division']);
    const autre = await (await fetch(`${url}/api/profils/${AUTRE}/reglages`)).json();
    expect(autre.operationsActives).toEqual(TOUTES);
  });

  it.each([
    ['aucune opération active', { operationsActives: [] }],
    ['opération inconnue', { operationsActives: ['addition', 'racine'] }],
    ['doublon', { operationsActives: ['addition', 'addition'] }],
    ['pas une liste', { operationsActives: 'addition' }],
    ['champ absent', {}],
    ['JSON illisible', '{operations'],
  ])('PUT refusé (400) : %s', async (_cas, corps) => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    const rep = await put(`${url}/api/profils/${PROFIL}/reglages`, corps);
    expect(rep.status).toBe(400);
    expect((await rep.json()).erreur).toBeTruthy();
  });

  it('profil invalide : 400 ; base indisponible : 503', async () => {
    let url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    expect((await fetch(`${url}/api/profils/Lea/reglages`)).status).toBe(400);
    serveur.close();
    url = await demarrer();
    expect((await fetch(`${url}/api/profils/${PROFIL}/reglages`)).status).toBe(503);
    expect((await put(`${url}/api/profils/${PROFIL}/reglages`, { operationsActives: ['addition'] })).status).toBe(503);
  });
});

describe('Modèle des réglages', () => {
  it('operationsActivesValides : au moins une opération connue, sans doublon', () => {
    expect(operationsActivesValides(['addition'])).toBe(true);
    expect(operationsActivesValides(TOUTES)).toBe(true);
    expect(operationsActivesValides([])).toBe(false);
    expect(operationsActivesValides(null)).toBe(false);
  });

  it('reglagesDepuis : document illisible → toutes actives', () => {
    expect(reglagesDepuis(null)).toEqual({ operationsActives: TOUTES, le: null });
    expect(reglagesDepuis({ operationsActives: [] })).toEqual({ operationsActives: TOUTES, le: null });
  });

  it('MongoDB : collection « reglages », index unique profil, upsert', async () => {
    const col = {
      createIndex: vi.fn(async () => 'index'),
      findOne: vi.fn(async () => null),
      findOneAndUpdate: vi.fn(async (_f, maj) => ({ ...maj.$set })),
    };
    const db = { collection: vi.fn(() => col) };
    const depot = creerDepotMongo(db);
    await depot.initialiser();
    expect(db.collection).toHaveBeenCalledWith(COLLECTION_REGLAGES);
    expect(col.createIndex).toHaveBeenCalledWith({ profilId: 1 }, { unique: true });
    expect((await depot.lireReglages(PROFIL)).operationsActives).toEqual(TOUTES);
    const r = await depot.enregistrerReglages(PROFIL, ['soustraction']);
    expect(r.operationsActives).toEqual(['soustraction']);
    const [filtre, maj, options] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({ profilId: PROFIL });
    expect(maj.$set.misAJourLe).toBeInstanceOf(Date);
    expect(options).toEqual({ upsert: true, returnDocument: 'after' });
  });
});
