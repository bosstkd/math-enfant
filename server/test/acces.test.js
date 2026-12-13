// Modèle d'accès de l'API : album ouvert ; progression et réglages protégés par la clé du profil (X-Cle-Parent).
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { ACCES_ROUTES, CLE_PARENT, OUVERT, routesDeclarees } from '../src/acces.js';
import { creerApp } from '../src/app.js';
import { creerDepotMemoire } from '../src/progression.js';
import { ENTETE_CLE_PARENT } from '../src/reglages.js';

const PROFIL = '0b5f0e2c-8a5d-4c3e-9f1a-2b3c4d5e6f70';
const cle = () => randomBytes(32).toString('hex');

let serveur;
async function demarrer(depot) {
  serveur = creerApp({ obtenirDepot: () => depot }).listen(0);
  await new Promise((r) => serveur.once('listening', r));
  return `http://127.0.0.1:${serveur.address().port}/api/profils/${PROFIL}`;
}
afterEach(() => serveur?.close());

const put = (url, corps, entetes = {}) =>
  fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...entetes }, body: JSON.stringify(corps) });

describe('Modèle d’accès déclaré', () => {
  it('chaque route de l’API est classée (aucune route oubliée, aucune classée en trop)', () => {
    expect(routesDeclarees(creerApp()).sort()).toEqual(Object.keys(ACCES_ROUTES).sort());
  });

  it('progression et réglages (lecture comprise) exigent la clé du profil ; album et santé sont ouverts', () => {
    for (const [route, acces] of Object.entries(ACCES_ROUTES)) {
      if (/\/(progression|reglages)/.test(route)) expect(acces, route).toBe(CLE_PARENT);
      else expect(acces, route).toBe(OUVERT);
    }
  });

  it('docs/04-api.md documente le même modèle d’accès (table « Accès »)', () => {
    const doc = readFileSync(new URL('../../docs/04-api.md', import.meta.url), 'utf8');
    const section = doc.split(/^## /m).find((s) => s.startsWith('Accès'));
    expect(section, 'section « ## Accès » absente').toBeDefined();
    const lignes = [...section.matchAll(/^\| `(GET|PUT) ([^`]+)` \| (ouvert|cle-parent) \|/gm)];
    const documente = Object.fromEntries(lignes.map(([, m, chemin, acces]) => [`${m} ${chemin}`, acces]));
    const attendu = Object.fromEntries(
      Object.entries(ACCES_ROUTES).map(([route, acces]) => [route.replace(/:(\w+)/g, '{$1}'), acces]),
    );
    expect(documente).toEqual(attendu);
  });
});

describe('API album ouverte (comme la progression)', () => {
  it('lecture et ajout sans aucune authentification, même pour un profil protégé par une clé parent', async () => {
    const url = await demarrer(creerDepotMemoire());
    const clePossedee = cle();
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
    const proprietaire = cle();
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

  it('profil déjà approprié par un tiers : le navigateur reçoit 403 avant d’avoir envoyé la moindre donnée', async () => {
    const depot = creerDepotMemoire();
    const url = await demarrer(depot);
    expect((await lire(`${url}/progression`, cle())).status).toBe(200); // tiers en premier
    const reponse = await put(`${url}/progression/addition`, serie(), { [ENTETE_CLE_PARENT]: cle() });
    expect(reponse.status).toBe(403);
    expect((await depot.lire(PROFIL)).totaux.addition).toEqual({ bonnes: 0, exercices: 0 });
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
