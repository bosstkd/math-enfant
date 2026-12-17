// Services démarrés par docker-compose.test.yml (service « tests ») : l'API répond sur sa route de santé avec
// MongoDB 4.4.29 connecté, le front construit est servi par nginx et relaie /api/ vers l'API, et une progression
// écrite par l'API est relue depuis la base. Ailleurs (URL_API_TEST / URL_FRONT_TEST absentes) : sauté.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { creerProfils, motDePasseTest, ouvrirSession } from './session.js';

const API = process.env.URL_API_TEST;
const FRONT = process.env.URL_FRONT_TEST;
const obtenir = (url, options = {}) => fetch(url, { ...options, signal: AbortSignal.timeout(10_000) });

describe.skipIf(!API)('API démarrée (conteneur api)', () => {
  it('répond sur /api/sante, base MongoDB connectée', async () => {
    const reponse = await obtenir(`${API}/api/sante`);
    expect(reponse.status).toBe(200);
    expect(await reponse.json()).toEqual({ statut: 'ok', base: 'connectee' });
  });

  it('enregistre puis relit une progression dans MongoDB 4.4.29', async () => {
    const cookie = await ouvrirSession(API); // compte parent + session exigés (story #255)
    const [profil] = await creerProfils(API, cookie, 1); // profil d'enfant du compte (story #258)
    const entetes = { 'Content-Type': 'application/json', cookie };
    const corps = { niveau: 2, serie: { niveau: 1, bonnes: 5, id: randomUUID() } };
    const ecrit = await obtenir(`${API}/api/profils/${profil}/progression/addition`, {
      method: 'PUT',
      headers: entetes,
      body: JSON.stringify(corps),
    });
    expect(ecrit.status, await ecrit.clone().text()).toBe(200);
    const lu = await (await obtenir(`${API}/api/profils/${profil}/progression`, { headers: entetes })).json();
    expect(lu.niveaux.addition).toBe(2);
    expect(lu.series.addition).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(lu.totaux.addition).toEqual({ bonnes: 5, exercices: 5 });
  });
});

// Story #255 : compte parent de bout en bout à travers nginx (relais /api/), avec l'API et MongoDB des conteneurs.
describe.skipIf(!FRONT)('Compte parent à travers le front (nginx → api → mongo)', () => {
  const poster = (chemin, corps) =>
    obtenir(`${FRONT}${chemin}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

  it('inscription, connexion (cookie httpOnly SameSite=Strict), déconnexion puis 401 avec l’ancien cookie', async () => {
    const email = `Parent-${randomUUID()}@Exemple.fr`;
    const motDePasse = motDePasseTest();
    let album = `${FRONT}/api/profils/${randomUUID()}/album`;
    expect((await obtenir(album)).status).toBe(401);
    expect((await poster('/api/compte', { email, motDePasse: 'abcdefg' })).status).toBe(400);
    expect((await poster('/api/compte', { email, motDePasse })).status).toBe(200);
    const inconnu = await poster('/api/session', { email: `x${email}`, motDePasse });
    const mauvais = await poster('/api/session', { email, motDePasse: `${motDePasse}x` });
    expect(inconnu.status).toBe(401);
    expect(await mauvais.text()).toBe(await inconnu.text());
    const connexion = await poster('/api/session', { email, motDePasse });
    expect(connexion.status).toBe(200);
    expect(await connexion.json()).toEqual({ email: email.toLowerCase(), compteId: expect.any(String) });
    expect(connexion.headers.get('set-cookie')).toMatch(/; Max-Age=2592000; HttpOnly; SameSite=Strict/);
    const cookie = connexion.headers.get('set-cookie').split(';')[0];
    expect((await obtenir(album, { headers: { cookie } })).status).toBe(403); // profil inconnu de ce compte
    const [profil] = await creerProfils(FRONT, cookie, 1);
    album = `${FRONT}/api/profils/${profil}/album`;
    expect((await obtenir(album, { headers: { cookie } })).status).toBe(200);
    expect((await obtenir(`${FRONT}/api/session`, { method: 'DELETE', headers: { cookie } })).status).toBe(204);
    expect((await obtenir(album, { headers: { cookie } })).status).toBe(401);
  });
});

describe.skipIf(!FRONT)('Front démarré (conteneur front, nginx)', () => {
  it('sert l’interface construite et son script', async () => {
    const reponse = await obtenir(`${FRONT}/`);
    expect(reponse.status).toBe(200);
    const html = await reponse.text();
    expect(html).toContain('<div id="root"></div>');
    const script = /<script[^>]+src="[^"]*?(assets\/[^"]+\.js)"/.exec(html)?.[1];
    expect(script, 'script construit par Vite').toBeTruthy();
    expect((await obtenir(`${FRONT}/${script}`)).status).toBe(200);
  });

  it('relaie /api/ vers l’API', async () => {
    const reponse = await obtenir(`${FRONT}/api/sante`);
    expect(reponse.status).toBe(200);
    expect(await reponse.json()).toMatchObject({ statut: 'ok', base: 'connectee' });
  });

  // Application installable (story #244) : manifeste, icônes et service worker servis par le vrai nginx.
  it('manifeste à la racine (application/manifest+json), chaque icône en 200, sw.js en Cache-Control: no-cache', async () => {
    const manifeste = await obtenir(`${FRONT}/manifest.webmanifest`);
    expect(manifeste.status).toBe(200);
    expect(manifeste.headers.get('content-type')).toMatch(/^application\/manifest\+json/);
    const { icons } = await manifeste.json();
    for (const icone of [...icons.map((i) => i.src), 'icons/apple-touch-icon-180.png']) {
      const reponse = await obtenir(`${FRONT}/${icone}`);
      expect(reponse.status, icone).toBe(200);
      expect(reponse.headers.get('content-type'), icone).toBe('image/png');
    }
    const sw = await obtenir(`${FRONT}/sw.js`);
    expect(sw.status).toBe(200);
    expect(sw.headers.get('cache-control')).toBe('no-cache');
  });
});
