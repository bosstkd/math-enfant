import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { AUTOCOLLANTS as AUTOCOLLANTS_CLIENT } from '../../client/src/data/autocollants.js';
import { IDS_AUTOCOLLANTS } from '../../partage/referentiel.js';
import { AUTOCOLLANTS, albumDepuis, attributionValide, autocollantValide } from '../src/album.js';
import { creerApp } from '../src/app.js';
import { demarrerApi } from './session.js';
import { creerDepotMemoire } from '../src/progression.js';

// Deux profils d'enfants du compte de la session (créés par demarrerApi, story #258).
let PROFIL;
let AUTRE;
let serveur;
// fetch du module : envoie le cookie de session ouverte par demarrer() (toutes les routes l'exigent, story #255).
let fetch = globalThis.fetch;
let base;
async function demarrer(options) {
  ({ serveur, base, fetch, profils: [PROFIL, AUTRE] } = await demarrerApi(creerApp, options));
  return `${base}/api/profils`;
}
afterEach(() => serveur?.close());

const put = (url, corps) =>
  fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

describe('Album : modèle', () => {
  it('mêmes 24 autocollants que le client (référentiel commun, aucune liste recopiée)', () => {
    expect(AUTOCOLLANTS).toBe(IDS_AUTOCOLLANTS);
    expect(AUTOCOLLANTS_CLIENT.map((a) => a.id)).toEqual(IDS_AUTOCOLLANTS);
    expect(AUTOCOLLANTS).toHaveLength(24);
  });

  it('validation et lecture', () => {
    expect(autocollantValide('soleil')).toBe(true);
    expect(autocollantValide('__proto__')).toBe(false);
    expect(attributionValide(randomUUID())).toBe(true);
    expect(attributionValide('x')).toBe(false);
    expect(albumDepuis(null)).toEqual({ autocollants: {} });
    expect(albumDepuis({ autocollants: { soleil: 2, lune: 0, inconnu: 1 } })).toEqual({ autocollants: { soleil: 2 } });
  });
});

describe('API album', () => {
  it('profil inconnu : album vide', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    expect(await (await fetch(`${url}/${PROFIL}/album`)).json()).toEqual({ profilId: PROFIL, autocollants: {} });
  });

  it('PUT ajoute un exemplaire ; même attribution renvoyée : comptée une fois ; profils séparés', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const id = randomUUID();
    expect((await put(`${url}/${PROFIL}/album/soleil`, { id })).status).toBe(200);
    await put(`${url}/${PROFIL}/album/soleil`, { id });
    const rep = await put(`${url}/${PROFIL}/album/soleil`, { id: randomUUID() });
    expect(await rep.json()).toEqual({ profilId: PROFIL, autocollants: { soleil: 2 } });
    expect((await (await fetch(`${url}/${AUTRE}/album`)).json()).autocollants).toEqual({});
  });

  it('refus : autocollant inconnu, attribution absente, profil invalide ; 503 sans base', async () => {
    const url = await demarrer({ obtenirDepot: () => creerDepotMemoire() });
    expect((await put(`${url}/${PROFIL}/album/inconnu`, { id: randomUUID() })).status).toBe(400);
    expect((await put(`${url}/${PROFIL}/album/soleil`, {})).status).toBe(400);
    expect((await put(`${url}/pas-un-uuid/album/soleil`, { id: randomUUID() })).status).toBe(400);
    serveur.close();
    let depot = creerDepotMemoire();
    const sansBase = await demarrer({ obtenirDepot: () => depot });
    depot = null; // session ouverte, puis base perdue
    expect((await fetch(`${sansBase}/${PROFIL}/album`)).status).toBe(503);
  });

  it('aucun score accepté ni stocké', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer({ obtenirDepot: () => depot });
    const rep = await put(`${url}/${PROFIL}/album/lune`, { id: randomUUID(), bonnes: 5 });
    expect(await rep.json()).toEqual({ profilId: PROFIL, autocollants: { lune: 1 } });
  });
});
