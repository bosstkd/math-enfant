import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerApp } from '../src/app.js';
import { demarrerApi } from './session.js';
import { creerDepotMemoire, creerDepotMongo } from '../src/progression.js';
import { COLLECTION_REGLAGES, operationsActivesValides, reglagesDepuis } from '../src/reglages.js';

// Deux profils d'enfants du compte de la session (créés par demarrerApi, story #258) ; un identifiant au hasard pour
// les tests du dépôt seul.
let PROFIL = '0b5f0e2c-8a5d-4c3e-9f1a-2b3c4d5e6f70';
let AUTRE;
const TOUTES = ['addition', 'soustraction', 'multiplication', 'division'];

let serveur;
// fetch du module : envoie le cookie de session ouverte par demarrer() (toutes les routes l'exigent, story #255).
let fetch = globalThis.fetch;
let base;
async function demarrer(options) {
  ({ serveur, base, fetch, profils: [PROFIL, AUTRE] } = await demarrerApi(creerApp, options));
  return `${base}`;
}
afterEach(() => serveur?.close());

const lire = (url) => fetch(url);
const put = (url, corps) =>
  fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: typeof corps === 'string' ? corps : JSON.stringify(corps),
  });

describe('API des réglages (opérations actives)', () => {
  it('par défaut : toutes les opérations sont actives', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    const rep = await lire(`${url}/api/profils/${PROFIL}/reglages`);
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ profilId: PROFIL, operationsActives: TOUTES, sons: true, version: 0, le: null });
  });

  it('enregistre les opérations actives par profil, dans l’ordre des opérations', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/api/profils/${PROFIL}/reglages`, { operationsActives: ['division', 'addition'] });
    expect(rep.status).toBe(200);
    const corps = await rep.json();
    expect(corps.operationsActives).toEqual(['addition', 'division']);
    expect(corps.version).toBe(1);
    expect(Number.isNaN(Date.parse(corps.le))).toBe(false);
    expect(JSON.stringify(corps)).not.toMatch(/cle|empreinte/i);

    const lu = await (await lire(`${url}/api/profils/${PROFIL}/reglages`)).json();
    expect(lu.operationsActives).toEqual(['addition', 'division']);
    const autre = await (await lire(`${url}/api/profils/${AUTRE}/reglages`)).json();
    expect(autre.operationsActives).toEqual(TOUTES);
  });

  it.each([
    ['aucune opération active', { operationsActives: [] }],
    ['opération inconnue', { operationsActives: ['addition', 'racine'] }],
    ['doublon', { operationsActives: ['addition', 'addition'] }],
    ['notion de jeu (pas une opération)', { operationsActives: ['addition', 'dizaines'] }],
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
    expect((await lire(`${url}/api/profils/Lea/reglages`)).status).toBe(400);
    serveur.close();
    let depot = creerDepotMemoire();
    url = await demarrer({ obtenirDepot: () => depot });
    depot = null; // session ouverte, puis base perdue
    expect((await lire(`${url}/api/profils/${PROFIL}/reglages`)).status).toBe(503);
    expect((await put(`${url}/api/profils/${PROFIL}/reglages`, { operationsActives: ['addition'] })).status).toBe(503);
  });
});

describe('API des réglages : profil du compte connecté (story #258)', () => {
  it('chaque profil a ses propres réglages ; le parent les modifie, la version augmente', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    expect((await put(`${url}/api/profils/${PROFIL}/reglages`, { operationsActives: ['addition'], sons: false })).status).toBe(200);
    const rep = await put(`${url}/api/profils/${PROFIL}/reglages`, { operationsActives: ['multiplication'] });
    expect(rep.status).toBe(200);
    expect(await (await lire(`${url}/api/profils/${PROFIL}/reglages`)).json()).toMatchObject({
      operationsActives: ['multiplication'],
      sons: false,
      version: 2,
    });
    expect(await (await lire(`${url}/api/profils/${AUTRE}/reglages`)).json()).toMatchObject({ operationsActives: TOUTES, sons: true, version: 0 });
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
    expect(reglagesDepuis(null)).toEqual({ operationsActives: TOUTES, sons: true, version: 0, le: null });
    expect(reglagesDepuis({ operationsActives: [] })).toEqual({ operationsActives: TOUTES, sons: true, version: 0, le: null });
    expect(reglagesDepuis({ operationsActives: ['addition'], version: 3, empreinteCleParent: 'x' })).toEqual({
      operationsActives: ['addition'],
      sons: true,
      version: 3,
      le: null,
    });
  });

  it('MongoDB : collection « reglages », index unique profil, upsert, version incrémentée', async () => {
    const col = {
      createIndex: vi.fn(async () => 'index'),
      findOne: vi.fn(async () => null),
      findOneAndUpdate: vi.fn(async (_f, maj) => ({ ...maj.$set, version: 1 })),
    };
    const db = { collection: vi.fn(() => col) };
    const depot = creerDepotMongo(db);
    await depot.initialiser();
    expect(db.collection).toHaveBeenCalledWith(COLLECTION_REGLAGES);
    expect(col.createIndex).toHaveBeenCalledWith({ profilId: 1 }, { unique: true });
    expect((await depot.lireReglages(PROFIL)).operationsActives).toEqual(TOUTES);
    const r = await depot.enregistrerReglages(PROFIL, ['soustraction']);
    expect(r).toMatchObject({ operationsActives: ['soustraction'], version: 1 });
    const [filtre, maj, options] = col.findOneAndUpdate.mock.calls[0];
    expect(filtre).toEqual({ profilId: PROFIL });
    expect(maj.$set.misAJourLe).toBeInstanceOf(Date);
    expect(maj.$inc).toEqual({ version: 1 });
    expect(options).toEqual({ upsert: true, returnDocument: 'after' });
  });

  it('MongoDB : réglage « Sons » enregistré avec les opérations, absent = inchangé', async () => {
    const col = { createIndex: vi.fn(), findOne: vi.fn(async () => null), findOneAndUpdate: vi.fn(async (_f, maj) => ({ ...maj.$set, version: 1 })) };
    const depot = creerDepotMongo({ collection: () => col });
    expect(await depot.enregistrerReglages(PROFIL, ['addition'], false)).toMatchObject({ sons: false });
    expect(col.findOneAndUpdate.mock.calls[0][1].$set.sons).toBe(false);
    await depot.enregistrerReglages(PROFIL, ['addition']);
    expect('sons' in col.findOneAndUpdate.mock.calls[1][1].$set).toBe(false);
  });

  it('MongoDB : deux premiers enregistrements simultanés (insertion en double refusée) → nouvel essai', async () => {
    const col = {
      createIndex: vi.fn(),
      findOneAndUpdate: vi.fn(async (_f, maj) => ({ ...maj.$set, version: 2 })),
    };
    col.findOneAndUpdate.mockRejectedValueOnce(Object.assign(new Error('E11000 duplicate key'), { code: 11000 }));
    const depot = creerDepotMongo({ collection: () => col });
    expect(await depot.enregistrerReglages(PROFIL, ['addition'])).toMatchObject({ version: 2 });
    expect(col.findOneAndUpdate).toHaveBeenCalledTimes(2);
    col.findOneAndUpdate.mockRejectedValueOnce(new Error('réseau'));
    await expect(depot.enregistrerReglages(PROFIL, ['addition'])).rejects.toThrow('réseau');
  });
});

describe('API des réglages : sons (story #232)', () => {
  it('sons autorisés par défaut ; le parent les coupe puis les remet, avec les opérations', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const chemin = `${url}/api/profils/${PROFIL}/reglages`;
    expect((await (await lire(chemin)).json()).sons).toBe(true);
    const coupe = await put(chemin, { operationsActives: ['addition'], sons: false });
    expect(coupe.status).toBe(200);
    expect(await coupe.json()).toMatchObject({ operationsActives: ['addition'], sons: false, version: 1 });
    expect((await (await lire(chemin)).json()).sons).toBe(false);
    // ancien client sans « sons » : réglage gardé
    expect(await (await put(chemin, { operationsActives: ['division'] })).json()).toMatchObject({ sons: false, version: 2 });
    expect(await (await put(chemin, { operationsActives: ['division'], sons: true })).json()).toMatchObject({ sons: true, version: 3 });
  });

  it.each([['texte', 'non'], ['nombre', 0], ['null', null]])('sons invalide (%s) → 400, rien enregistré', async (_nom, sons) => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/api/profils/${PROFIL}/reglages`, { operationsActives: ['addition'], sons });
    expect(rep.status).toBe(400);
    expect((await depot.lireReglages(PROFIL)).version).toBe(0);
  });
});
