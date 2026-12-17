// Modèle d'accès de l'API : session du compte parent exigée partout sauf santé, création de compte et connexion
// (story #255) ; progression et réglages protégés en plus par la clé du profil (X-Cle-Parent).
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { ACCES_ROUTES, OUVERT, SESSION, SESSION_CLE_PARENT, routesDeclarees } from '../src/acces.js';
import { creerApp } from '../src/app.js';
import { demarrerApi, fetchAvecCookie } from './session.js';
import { creerDepotMemoire } from '../src/progression.js';
import { profilDepuisCle } from '../../partage/profil.js';
import { ENTETE_CLE_PARENT, empreinteCle } from '../src/reglages.js';

const cle = () => randomBytes(32).toString('hex');
// Navigateur : clé aléatoire, profil dérivé de cette clé (services/progression.js du client).
const CLE_NAVIGATEUR = cle();
const PROFIL = profilDepuisCle(CLE_NAVIGATEUR);

let serveur;
// fetch du module : envoie le cookie de session ouverte par demarrer().
let fetch = globalThis.fetch;
let base;
async function demarrer(depot, profil = PROFIL) {
  ({ serveur, base, fetch } = await demarrerApi(creerApp, { obtenirDepot: () => depot }));
  return `${base}/api/profils/${profil}`;
}
afterEach(() => serveur?.close());

const put = (url, corps, entetes = {}) =>
  fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...entetes }, body: JSON.stringify(corps) });

describe('Modèle d’accès déclaré', () => {
  it('chaque route de l’API est classée (aucune route oubliée, aucune classée en trop)', () => {
    expect(routesDeclarees(creerApp()).sort()).toEqual(Object.keys(ACCES_ROUTES).sort());
  });

  it('seules santé, création de compte et connexion sont ouvertes ; progression et réglages exigent aussi la clé', () => {
    for (const [route, acces] of Object.entries(ACCES_ROUTES)) {
      if (['GET /api/sante', 'POST /api/compte', 'POST /api/session'].includes(route)) expect(acces, route).toBe(OUVERT);
      else if (/\/(progression|reglages)/.test(route)) expect(acces, route).toBe(SESSION_CLE_PARENT);
      else expect(acces, route).toBe(SESSION);
    }
  });

  it('chaque route non ouverte renvoie 401 sans session (ni cookie, ni cookie falsifié), même avec la clé du profil', async () => {
    const url = await demarrer(creerDepotMemoire());
    const faux = fetchAvecCookie('lmej_session=abc.def');
    for (const [route, acces] of Object.entries(ACCES_ROUTES)) {
      if (acces === OUVERT) continue;
      const [methode, chemin] = route.split(' ');
      const adresse = base + chemin.replace(':profilId', PROFIL).replace(':operation', 'addition').replace(':autocollant', 'soleil');
      const init = { method: methode, headers: { 'Content-Type': 'application/json', [ENTETE_CLE_PARENT]: CLE_NAVIGATEUR } };
      if (methode === 'PUT') init.body = JSON.stringify({ niveau: 1, operationsActives: ['addition'], id: randomUUID() });
      expect((await globalThis.fetch(adresse, init)).status, route).toBe(401);
      expect((await faux(adresse, init)).status, route).toBe(401);
    }
    expect(url).toContain(PROFIL);
  });

  it('docs/04-api.md documente le même modèle d’accès (table « Accès »)', () => {
    const doc = readFileSync(new URL('../../docs/04-api.md', import.meta.url), 'utf8');
    const section = doc.split(/^## /m).find((s) => s.startsWith('Accès'));
    expect(section, 'section « ## Accès » absente').toBeDefined();
    const lignes = [...section.matchAll(/^\| `(GET|PUT|POST|PATCH|DELETE) ([^`]+)` \| (ouvert|session|session\+cle-parent) \|/gm)];
    const documente = Object.fromEntries(lignes.map(([, m, chemin, acces]) => [`${m} ${chemin}`, acces]));
    const attendu = Object.fromEntries(
      Object.entries(ACCES_ROUTES).map(([route, acces]) => [route.replace(/:(\w+)/g, '{$1}'), acces]),
    );
    expect(documente).toEqual(attendu);
  });
});

describe('API album : session seule, sans clé du profil', () => {
  it('lecture et ajout sans clé du profil, même pour un profil protégé par une clé parent', async () => {
    const url = await demarrer(creerDepotMemoire());
    const clePossedee = CLE_NAVIGATEUR;
    expect((await put(`${url}/reglages`, { operationsActives: ['addition'] }, { [ENTETE_CLE_PARENT]: clePossedee })).status).toBe(200);

    // Sans en-tête : accepté.
    const ajout = await put(`${url}/album/soleil`, { id: randomUUID() });
    expect(ajout.status).toBe(200);
    // Une autre clé que celle du parent est simplement ignorée (aucun 401/403 sur l'album).
    const autreCle = await put(`${url}/album/soleil`, { id: randomUUID() }, { [ENTETE_CLE_PARENT]: cle() });
    expect(autreCle.status).toBe(200);
    const lecture = await fetch(`${url}/album`, { headers: { [ENTETE_CLE_PARENT]: 'illisible' } });
    expect(lecture.status).toBe(200);
    expect(await lecture.json()).toEqual({ profilId: PROFIL, autocollants: { soleil: 2 } });

    // Les réglages restent protégés : la clé parent n'est pas affaiblie par l'ouverture de l'album.
    expect((await put(`${url}/reglages`, { operationsActives: ['division'] })).status).toBe(401);
    expect((await put(`${url}/reglages`, { operationsActives: ['division'] }, { [ENTETE_CLE_PARENT]: cle() })).status).toBe(403);
  });

});

describe('Clé du profil : progression et réglages protégés', () => {
  const serie = () => ({ niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } });
  const lire = (url, c) => fetch(url, { headers: c ? { [ENTETE_CLE_PARENT]: c } : {} });

  it('sans clé ou clé illisible : 401 en lecture comme en écriture, rien n’est enregistré', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer(depot);
    expect((await lire(`${url}/progression`)).status).toBe(401);
    expect((await lire(`${url}/reglages`, 'illisible')).status).toBe(401);
    expect((await put(`${url}/progression/addition`, serie())).status).toBe(401);
    expect((await depot.lire(PROFIL)).totaux.addition).toEqual({ bonnes: 0, exercices: 0 });
  });

  it('la première requête du navigateur protège le profil : un tiers qui connaît l’UUID ne lit ni n’envoie rien (403)', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer(depot);
    const proprietaire = CLE_NAVIGATEUR;
    // première requête du navigateur (lecture des réglages à l'accueil) : le profil lui est attribué
    expect((await lire(`${url}/reglages`, proprietaire)).status).toBe(200);
    expect((await put(`${url}/progression/addition`, serie(), { [ENTETE_CLE_PARENT]: proprietaire })).status).toBe(200);

    const intrus = cle();
    const lecture = await lire(`${url}/progression`, intrus);
    expect(lecture.status).toBe(403);
    expect(await lecture.text()).not.toMatch(/bonnes|niveaux|empreinte/);
    expect((await lire(`${url}/reglages`, intrus)).status).toBe(403);
    expect((await put(`${url}/progression/addition`, { niveau: 1, serie: { niveau: 1, bonnes: 0, numero: 9 } }, { [ENTETE_CLE_PARENT]: intrus })).status).toBe(403);
    expect((await put(`${url}/reglages`, { operationsActives: ['division'] }, { [ENTETE_CLE_PARENT]: intrus })).status).toBe(403);

    const lu = await (await lire(`${url}/progression`, proprietaire)).json();
    expect(lu.totaux.addition).toEqual({ bonnes: 5, exercices: 5 });
    expect(lu.niveaux.addition).toBe(2);
  });

  it('un tiers qui connaît l’UUID avant la toute première requête ne peut pas s’approprier le profil', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer(depot);
    // Le tiers arrive le premier, avec sa propre clé : l'identifiant n'est pas dérivé de sa clé → refus.
    const tiers = cle();
    expect((await lire(`${url}/progression`, tiers)).status).toBe(403);
    expect((await lire(`${url}/reglages`, tiers)).status).toBe(403);
    expect((await put(`${url}/progression/addition`, serie(), { [ENTETE_CLE_PARENT]: tiers })).status).toBe(403);
    expect((await depot.lire(PROFIL)).totaux.addition).toEqual({ bonnes: 0, exercices: 0 });
    // Le navigateur garde son UUID d'origine : sa clé réserve le profil, le tiers reste refusé.
    expect((await put(`${url}/progression/addition`, serie(), { [ENTETE_CLE_PARENT]: CLE_NAVIGATEUR })).status).toBe(200);
    expect((await lire(`${url}/progression`, tiers)).status).toBe(403);
    expect((await depot.lire(PROFIL)).totaux.addition).toEqual({ bonnes: 5, exercices: 5 });
  });

  it('identifiant non dérivé d’une clé (ancien profil jamais envoyé) : personne ne peut le réserver', async () => {
    const ancien = randomUUID();
    const url = await demarrer(creerDepotMemoire(), ancien);
    expect((await lire(`${url}/reglages`, cle())).status).toBe(403);
    expect((await lire(`${url}/reglages`, CLE_NAVIGATEUR)).status).toBe(403);
  });

  it('ancien profil déjà réservé (avant la dérivation) : sa clé reste acceptée, toute autre refusée', async () => {
    const depot = creerDepotMemoire();
    const ancien = randomUUID();
    const sienne = cle();
    await depot.verifierCle(ancien, empreinteCle(sienne), true);
    const url = await demarrer(depot, ancien);
    expect((await put(`${url}/progression/addition`, serie(), { [ENTETE_CLE_PARENT]: sienne })).status).toBe(200);
    expect((await lire(`${url}/progression`, cle())).status).toBe(403);
  });

  it('l’album ne renvoie que des données de jeu : identifiant anonyme et nombre d’exemplaires par autocollant', async () => {
    const url = await demarrer(creerDepotMemoire());
    await put(`${url}/album/lune`, { id: randomUUID(), prenom: 'Léa', age: 7, bonnes: 5 });
    const corps = await (await fetch(`${url}/album`)).json();
    expect(Object.keys(corps).sort()).toEqual(['autocollants', 'profilId']);
    expect(corps.autocollants).toEqual({ lune: 1 });
    expect(JSON.stringify(corps)).not.toMatch(/Léa|prenom|age|bonnes|idsAttributions/);
  });
});
