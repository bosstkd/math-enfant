// Profils d'enfants du compte parent (story #256) : surnom (1 à 20 caractères, espaces retirés), avatar embarqué,
// 6 profils au plus, renommage, suppression en cascade, session exigée (401) et appartenance au compte (403).
import { randomBytes, randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDS_AVATARS, PROFILS_MAX, SURNOM_MAX, avatarValide, normaliserSurnom, surnomValide } from '../../partage/enfants.js';
import { creerApp } from '../src/app.js';
import { COLLECTIONS_DU_PROFIL } from '../src/enfants.js';
import { creerDepotMemoire } from '../src/progression.js';
import { empreinteCle } from '../src/reglages.js';
import { demarrerApi, fetchAvecCookie, ouvrirSession } from './session.js';

let serveur;
afterEach(() => serveur?.close());

let base;
let fetch;
let depot;
async function demarrer() {
  depot = creerDepotMemoire();
  ({ serveur, base, fetch } = await demarrerApi(creerApp, { obtenirDepot: () => depot }));
}

const envoyer = (f, methode, chemin, corps) =>
  f(`${base}${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
const creer = (corps, f = fetch) => envoyer(f, 'POST', '/api/profils', corps);
const lister = async (f = fetch) => (await f(`${base}/api/profils`)).json();

describe('Règles communes du surnom et de l’avatar (partage/enfants.js)', () => {
  it('surnom : 1 à 20 caractères après retrait des espaces de début et de fin', () => {
    expect(SURNOM_MAX).toBe(20);
    expect(normaliserSurnom('  Lou  ')).toBe('Lou');
    expect(surnomValide('L')).toBe(true);
    expect(surnomValide('a'.repeat(20))).toBe(true);
    expect(surnomValide(`  ${'a'.repeat(20)}  `)).toBe(true); // espaces retirés avant de compter
    expect(surnomValide('é'.repeat(20))).toBe(true); // caractères, pas octets
    for (const invalide of ['', '   ', 'a'.repeat(21), null, undefined, 12, 'Lou\u0000', ['Lou']]) {
      expect(surnomValide(invalide), JSON.stringify(invalide)).toBe(false);
    }
  });

  it('avatars : illustrations embarquées seulement (identifiants simples, aucune adresse)', () => {
    expect(IDS_AVATARS.length).toBeGreaterThanOrEqual(6);
    for (const id of IDS_AVATARS) {
      expect(id).toMatch(/^[a-z-]+$/);
      expect(avatarValide(id)).toBe(true);
    }
    for (const invalide of ['', 'https://exemple.fr/chat.png', 'chat.png', undefined]) expect(avatarValide(invalide)).toBe(false);
    expect(PROFILS_MAX).toBe(6);
  });
});

describe('API des profils d’enfants', () => {
  it('chaque route renvoie 401 sans session', async () => {
    await demarrer();
    const id = randomUUID();
    const sans = globalThis.fetch;
    expect((await sans(`${base}/api/profils`)).status).toBe(401);
    expect((await envoyer(sans, 'POST', '/api/profils', { surnom: 'Lou', avatarId: 'chat' })).status).toBe(401);
    expect((await envoyer(sans, 'PATCH', `/api/profils/${id}`, { surnom: 'Lou' })).status).toBe(401);
    expect((await envoyer(sans, 'DELETE', `/api/profils/${id}`)).status).toBe(401);
  });

  it('création : surnom sans espaces autour, avatar choisi ; aucune autre information enregistrée', async () => {
    await demarrer();
    const rep = await creer({ surnom: '  Lou  ', avatarId: 'chat', prenom: 'Louise Martin', age: 7, photo: 'data:x' });
    expect(rep.status).toBe(201);
    const profil = await rep.json();
    expect(profil).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), surnom: 'Lou', avatarId: 'chat' });
    const { profils, max } = await lister();
    expect(max).toBe(6);
    expect(profils).toEqual([profil]);
    const stocke = await depot.lireProfil(profil.id);
    expect(Object.keys(stocke).sort()).toEqual(['avatarId', 'compteId', 'id', 'surnom']);
  });

  it('surnom vide ou de plus de 20 caractères : 400 ; 1 et 20 caractères acceptés ; avatar inconnu : 400', async () => {
    await demarrer();
    for (const surnom of ['', '    ', 'a'.repeat(21), undefined, 5]) {
      expect((await creer({ surnom, avatarId: 'chat' })).status, JSON.stringify(surnom)).toBe(400);
    }
    expect((await creer({ surnom: 'Lou', avatarId: 'https://exemple.fr/a.png' })).status).toBe(400);
    expect((await lister()).profils).toEqual([]);
    expect((await creer({ surnom: 'L', avatarId: 'chat' })).status).toBe(201);
    expect((await creer({ surnom: 'a'.repeat(20), avatarId: 'chien' })).status).toBe(201);
    expect((await lister()).profils.map((p) => p.surnom)).toEqual(['L', 'a'.repeat(20)]);
  });

  it('6 profils au plus : le 7e est refusé (400) ; une place libérée permet d’en recréer un', async () => {
    await demarrer();
    const ids = [];
    for (let i = 1; i <= PROFILS_MAX; i++) {
      const rep = await creer({ surnom: `Enfant ${i}`, avatarId: IDS_AVATARS[i % IDS_AVATARS.length] });
      expect(rep.status).toBe(201);
      ids.push((await rep.json()).id);
    }
    const septieme = await creer({ surnom: 'Enfant 7', avatarId: 'chat' });
    expect(septieme.status).toBe(400);
    expect((await septieme.json()).erreur).toMatch(/6/);
    expect((await lister()).profils).toHaveLength(6);
    // les profils d'un autre compte ne comptent pas
    const autre = fetchAvecCookie(await ouvrirSession(base));
    expect((await creer({ surnom: 'Autre', avatarId: 'chat' }, autre)).status).toBe(201);
    expect((await envoyer(fetch, 'DELETE', `/api/profils/${ids[0]}`)).status).toBe(204);
    expect((await creer({ surnom: 'Enfant 7', avatarId: 'chat' })).status).toBe(201);
  });

  it('renommage et changement d’avatar : visibles aussitôt ; mêmes règles qu’à la création', async () => {
    await demarrer();
    const { id } = await (await creer({ surnom: 'Lou', avatarId: 'chat' })).json();
    const renomme = await envoyer(fetch, 'PATCH', `/api/profils/${id}`, { surnom: ' Loulou ' });
    expect(renomme.status).toBe(200);
    expect(await renomme.json()).toEqual({ id, surnom: 'Loulou', avatarId: 'chat' });
    const avatar = await envoyer(fetch, 'PATCH', `/api/profils/${id}`, { avatarId: 'panda' });
    expect(await avatar.json()).toEqual({ id, surnom: 'Loulou', avatarId: 'panda' });
    expect((await lister()).profils).toEqual([{ id, surnom: 'Loulou', avatarId: 'panda' }]);
    for (const corps of [{}, { surnom: '' }, { surnom: 'a'.repeat(21) }, { avatarId: 'inconnu' }]) {
      expect((await envoyer(fetch, 'PATCH', `/api/profils/${id}`, corps)).status, JSON.stringify(corps)).toBe(400);
    }
    expect((await envoyer(fetch, 'PATCH', `/api/profils/${randomUUID()}`, { surnom: 'X' })).status).toBe(404);
    expect((await envoyer(fetch, 'PATCH', '/api/profils/pas-un-uuid', { surnom: 'X' })).status).toBe(400);
  });

  it('profil d’un autre compte : 403 pour le renommer, le supprimer ou lire/écrire ses données ; jamais listé', async () => {
    await demarrer();
    const { id } = await (await creer({ surnom: 'Lou', avatarId: 'chat' })).json();
    const autre = fetchAvecCookie(await ouvrirSession(base));
    expect((await lister(autre)).profils).toEqual([]);
    expect((await envoyer(autre, 'PATCH', `/api/profils/${id}`, { surnom: 'Pirate' })).status).toBe(403);
    expect((await envoyer(autre, 'DELETE', `/api/profils/${id}`)).status).toBe(403);
    expect((await autre(`${base}/api/profils/${id}/album`)).status).toBe(403);
    expect((await envoyer(autre, 'PUT', `/api/profils/${id}/album/soleil`, { id: randomUUID() })).status).toBe(403);
    const cle = randomBytes(32).toString('hex');
    const entetes = { 'X-Cle-Parent': cle };
    expect((await autre(`${base}/api/profils/${id}/progression`, { headers: entetes })).status).toBe(403);
    expect((await autre(`${base}/api/profils/${id}/reglages`, { headers: entetes })).status).toBe(403);
    expect((await lister()).profils).toEqual([{ id, surnom: 'Lou', avatarId: 'chat' }]);
  });

  it('suppression : le profil et toutes ses données (progression, niveaux, séries, album, opérations, sons) effacés', async () => {
    await demarrer();
    const { id } = await (await creer({ surnom: 'Lou', avatarId: 'chat' })).json();
    const { id: garde } = await (await creer({ surnom: 'Sam', avatarId: 'chien' })).json();
    for (const p of [id, garde]) {
      await depot.enregistrer(p, 'addition', 2, { niveau: 1, bonnes: 5, numero: 1 });
      await depot.enregistrer(p, 'dizaines', 1, { niveau: 1, bonnes: 2, numero: 2 });
      await depot.enregistrerReglages(p, ['addition'], empreinteCle(randomBytes(32).toString('hex')), false);
      expect((await envoyer(fetch, 'PUT', `/api/profils/${p}/album/soleil`, { id: randomUUID() })).status).toBe(200);
      expect(depot.contientDonnees(p)).toBe(true);
    }
    expect((await envoyer(fetch, 'DELETE', `/api/profils/${id}`)).status).toBe(204);
    expect(depot.contientDonnees(id)).toBe(false);
    expect(await depot.lireProfil(id)).toBeNull();
    const lu = await depot.lire(id);
    expect(lu.niveaux.addition).toBe(1);
    expect(Object.values(lu.series).every((x) => x === null)).toBe(true);
    expect(lu.totaux.addition).toEqual({ bonnes: 0, exercices: 0 });
    expect(await depot.lireReglages(id)).toMatchObject({ version: 0, sons: true });
    expect((await depot.lireAlbum(id)).autocollants).toEqual({});
    // l'autre profil du compte est intact
    expect(depot.contientDonnees(garde)).toBe(true);
    expect((await depot.lire(garde)).niveaux.addition).toBe(2);
    expect((await lister()).profils.map((p) => p.id)).toEqual([garde]);
    // déjà supprimé : 404
    expect((await envoyer(fetch, 'DELETE', `/api/profils/${id}`)).status).toBe(404);
  });

  it('cascade MongoDB : progressions, albums et réglages', () => {
    expect([...COLLECTIONS_DU_PROFIL].sort()).toEqual(['albums', 'progressions', 'reglages']);
  });
});
