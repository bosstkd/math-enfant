// Modèle d'accès de l'API : session du compte parent exigée partout sauf santé, création de compte et connexion
// (story #255) ; données de jeu (progression, réglages, album) d'un profil d'enfant du compte connecté seulement
// (story #258) : accès croisé entre deux familles A et B refusé (403) sur chaque route, données de B intactes.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { ACCES_ROUTES, OUVERT, SESSION, SESSION_PROFIL, routesDeclarees } from '../src/acces.js';
import { creerApp } from '../src/app.js';
import { creerProfils, demarrerApi, fetchAvecCookie, ouvrirSession } from './session.js';
import { creerDepotMemoire } from '../src/progression.js';

let serveur;
// fetch du module : envoie le cookie de session ouverte par demarrer() (famille A).
let fetch = globalThis.fetch;
let base;
let depot;
let profilsA;
async function demarrer() {
  depot = creerDepotMemoire();
  ({ serveur, base, fetch, profils: profilsA } = await demarrerApi(creerApp, { obtenirDepot: () => depot }));
}
afterEach(() => serveur?.close());

const json = (methode, corps) => ({ method: methode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
// Corps valide de chaque route d'écriture (un refus ne peut donc venir que du contrôle d'accès).
const CORPS = {
  PUT: { niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 }, operationsActives: ['addition'], sons: false, id: randomUUID() },
  PATCH: { surnom: 'Pirate' },
};
const adresse = (chemin, profil) =>
  base + chemin.replace(':profilId', profil).replace(':operation', 'addition').replace(':autocollant', 'soleil');
const requete = (f, route, profil) => {
  const [methode, chemin] = route.split(' ');
  return f(adresse(chemin, profil), CORPS[methode] ? json(methode, { ...CORPS[methode], id: randomUUID() }) : { method: methode });
};
const routesDuProfil = () => Object.entries(ACCES_ROUTES).filter(([route]) => route.includes(':profilId'));

describe('Modèle d’accès déclaré', () => {
  it('chaque route de l’API est classée (aucune route oubliée, aucune classée en trop)', () => {
    expect(routesDeclarees(creerApp()).sort()).toEqual(Object.keys(ACCES_ROUTES).sort());
  });

  it('seules santé, création de compte, connexion et mot de passe oublié sont ouvertes ; données d’un profil = session + profil du compte', () => {
    const ouvertes = ['GET /api/sante', 'POST /api/compte', 'POST /api/session', 'POST /api/compte/reinitialisation', 'POST /api/compte/mot-de-passe'];
    for (const [route, acces] of Object.entries(ACCES_ROUTES)) {
      if (ouvertes.includes(route)) expect(acces, route).toBe(OUVERT);
      else if (/\/api\/profils\/:profilId\/(progression|reglages|album|rattachement)/.test(route)) expect(acces, route).toBe(SESSION_PROFIL);
      else expect(acces, route).toBe(SESSION);
    }
  });

  it('chaque route non ouverte renvoie 401 sans session (ni cookie, ni cookie falsifié)', async () => {
    await demarrer();
    const faux = fetchAvecCookie('lmej_session=abc.def');
    for (const [route, acces] of Object.entries(ACCES_ROUTES)) {
      if (acces === OUVERT) continue;
      expect((await requete(globalThis.fetch, route, profilsA[0])).status, route).toBe(401);
      expect((await requete(faux, route, profilsA[0])).status, route).toBe(401);
    }
  });

  it('docs/04-api.md documente le même modèle d’accès (table « Accès »)', () => {
    const doc = readFileSync(new URL('../../docs/04-api.md', import.meta.url), 'utf8');
    const section = doc.split(/^## /m).find((s) => s.startsWith('Accès'));
    expect(section, 'section « ## Accès » absente').toBeDefined();
    const lignes = [...section.matchAll(/^\| `(GET|PUT|POST|PATCH|DELETE) ([^`]+)` \| (ouvert|session|session\+profil) \|/gm)];
    const documente = Object.fromEntries(lignes.map(([, m, chemin, acces]) => [`${m} ${chemin}`, acces]));
    const attendu = Object.fromEntries(
      Object.entries(ACCES_ROUTES).map(([route, acces]) => [route.replace(/:(\w+)/g, '{$1}'), acces]),
    );
    expect(documente).toEqual(attendu);
  });

  it('aucune clé de profil (en-tête X-Cle-Parent) n’est plus lue par l’API', () => {
    for (const f of ['app.js', 'reglages.js', 'progression.js', 'acces.js']) {
      const source = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
      expect(source, f).not.toMatch(/x-cle-parent|verifierCle|empreinteCle\(/i);
    }
  });
});

describe('Accès croisé entre deux familles A et B (story #258)', () => {
  // Famille B : son compte, son profil d'enfant, des données dans chaque collection.
  async function familleB() {
    const cookie = await ouvrirSession(base);
    const [profil] = await creerProfils(base, cookie, 1);
    const b = fetchAvecCookie(cookie);
    await b(`${base}/api/profils/${profil}/progression/addition`, json('PUT', { niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } }));
    await b(`${base}/api/profils/${profil}/album/lune`, json('PUT', { id: randomUUID() }));
    await b(`${base}/api/profils/${profil}/reglages`, json('PUT', { operationsActives: ['division'], sons: true }));
    const lire = async () => ({
      progression: await (await b(`${base}/api/profils/${profil}/progression`)).json(),
      album: await (await b(`${base}/api/profils/${profil}/album`)).json(),
      reglages: await (await b(`${base}/api/profils/${profil}/reglages`)).json(),
      profils: await (await b(`${base}/api/profils`)).json(),
    });
    return { profil, lire };
  }

  it('A ne peut ni lire, ni modifier, ni supprimer les données d’un profil de B : 403 sur chaque route', async () => {
    await demarrer();
    const b = await familleB();
    const avant = await b.lire();
    const routes = routesDuProfil();
    expect(routes.length).toBeGreaterThanOrEqual(8);
    for (const [route] of routes) {
      const rep = await requete(fetch, route, b.profil);
      expect(rep.status, route).toBe(403);
      expect(await rep.text(), route).not.toMatch(/niveaux|autocollants|operationsActives|surnom/);
    }
    expect(await b.lire()).toEqual(avant);
    expect((await (await fetch(`${base}/api/profils`)).json()).profils.map((p) => p.id)).not.toContain(b.profil);
  });

  it('B ne peut pas davantage atteindre les profils de A (règle symétrique), A garde ses données', async () => {
    await demarrer();
    await fetch(`${base}/api/profils/${profilsA[0]}/album/soleil`, json('PUT', { id: randomUUID() }));
    const cookieB = await ouvrirSession(base);
    for (const [route] of routesDuProfil()) {
      expect((await requete(fetchAvecCookie(cookieB), route, profilsA[0])).status, route).toBe(403);
    }
    expect((await (await fetch(`${base}/api/profils/${profilsA[0]}/album`)).json()).autocollants).toEqual({ soleil: 1 });
  });

  it('profil inconnu (ancien profil anonyme d’appareil, ou supprimé) : 403 sur les routes de données, rien n’est écrit', async () => {
    await demarrer();
    const inconnu = randomUUID();
    for (const [route, acces] of routesDuProfil()) {
      if (acces !== SESSION_PROFIL) continue;
      expect((await requete(fetch, route, inconnu)).status, route).toBe(403);
    }
    expect(depot.contientDonnees(inconnu)).toBe(false);
  });
});

describe('Deux profils du même compte jouent l’un après l’autre (story #258)', () => {
  it('la progression et l’album de l’un ne changent pas ceux de l’autre', async () => {
    await demarrer();
    const [lou, sam] = profilsA;
    const lire = async (p) => ({
      progression: await (await fetch(`${base}/api/profils/${p}/progression`)).json(),
      album: await (await fetch(`${base}/api/profils/${p}/album`)).json(),
    });
    // Lou joue : une série réussie en addition, un autocollant.
    await fetch(`${base}/api/profils/${lou}/progression/addition`, json('PUT', { niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } }));
    await fetch(`${base}/api/profils/${lou}/album/soleil`, json('PUT', { id: randomUUID() }));
    const louApres = await lire(lou);
    expect(louApres.progression.niveaux.addition).toBe(2);
    expect(louApres.album.autocollants).toEqual({ soleil: 1 });
    const samVierge = await lire(sam);
    expect(samVierge.progression.niveaux.addition).toBe(1);
    expect(samVierge.progression.totaux.addition).toEqual({ bonnes: 0, exercices: 0 });
    expect(samVierge.album.autocollants).toEqual({});

    // Puis Sam : même numéro de série (numérotation propre à chaque profil), autre notion, autre autocollant.
    await fetch(`${base}/api/profils/${sam}/progression/addition`, json('PUT', { niveau: 1, serie: { niveau: 1, bonnes: 2, numero: 1 } }));
    await fetch(`${base}/api/profils/${sam}/album/lune`, json('PUT', { id: randomUUID() }));
    const samApres = await lire(sam);
    expect(samApres.progression.niveaux.addition).toBe(1);
    expect(samApres.progression.totaux.addition).toEqual({ bonnes: 2, exercices: 5 });
    expect(samApres.album.autocollants).toEqual({ lune: 1 });
    expect(await lire(lou)).toEqual(louApres);
  });
});
