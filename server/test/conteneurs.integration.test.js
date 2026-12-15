// Services démarrés par docker-compose.test.yml (service « tests ») : l'API répond sur sa route de santé avec
// MongoDB 4.4.29 connecté, le front construit est servi par nginx et relaie /api/ vers l'API, et une progression
// écrite par l'API est relue depuis la base. Ailleurs (URL_API_TEST / URL_FRONT_TEST absentes) : sauté.
import { randomBytes, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { profilDepuisCle } from '../../partage/profil.js';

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
    const cle = randomBytes(32).toString('hex');
    const profil = profilDepuisCle(cle);
    const entetes = { 'Content-Type': 'application/json', 'X-Cle-Parent': cle };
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
});
