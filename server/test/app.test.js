import { afterEach, describe, expect, it } from 'vitest';
import { creerApp } from '../src/app.js';
import { creerDepotMemoire } from '../src/progression.js';
import { COUT_TESTS, ouvrirSession } from './session.js';

let serveur;

async function demarrer(options) {
  serveur = creerApp({ coutHachage: COUT_TESTS, ...options }).listen(0);
  await new Promise((r) => serveur.once('listening', r));
  return `http://127.0.0.1:${serveur.address().port}`;
}

afterEach(() => serveur?.close());

describe('API', () => {
  it('GET /api/sante indique que la base est connectée', async () => {
    const url = await demarrer({ etatBase: async () => true });
    const rep = await fetch(`${url}/api/sante`);
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ statut: 'ok', base: 'connectee' });
  });

  it('GET /api/sante reste disponible sans base', async () => {
    const url = await demarrer({
      etatBase: async () => {
        throw new Error('pas de base');
      },
    });
    expect(await (await fetch(`${url}/api/sante`)).json()).toEqual({
      statut: 'ok',
      base: 'indisponible',
    });
  });

  it('route API inconnue : 401 sans session, 404 avec', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    expect((await fetch(`${url}/api/inconnue`)).status).toBe(401);
    const cookie = await ouvrirSession(url);
    expect((await fetch(`${url}/api/inconnue`, { headers: { cookie } })).status).toBe(404);
  });
});
