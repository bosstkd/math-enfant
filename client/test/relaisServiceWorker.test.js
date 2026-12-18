// @vitest-environment node
// Story #266 (CI de main rouge sous WebKit, horsConnexion.pwa.js « série jouée hors ligne… ») : le relais des tests
// hors connexion (e2e/serviceWorker.js) ferme la connexion après chaque réponse, fichiers du build compris, pour
// qu'aucune connexion gardée dans le pool du navigateur ne survive à `couper()` et ne fasse échouer le premier
// envoi au retour du réseau. Vérifié ici avec de vrais sockets.
import { createServer, request } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FERMER, apiAvecEtat, relaisApplication } from '../e2e/serviceWorker.js';

let build;
let relais;

// Requête HTTP brute : statut + en-tête connection, ou 'echec' si le serveur coupe.
const lire = (adresse, methode = 'GET', corps) =>
  new Promise((fin) => {
    const req = request(adresse, { method: methode, agent: false, headers: corps ? { 'content-type': 'application/json' } : {} }, (rep) => {
      rep.resume();
      rep.on('end', () => fin({ statut: rep.statusCode, connexion: rep.headers.connection }));
    });
    req.on('error', () => fin('echec'));
    req.end(corps);
  });

beforeEach(async () => {
  vi.unstubAllGlobals(); // le relais va chercher les fichiers du build avec le vrai fetch (setup.js le simule hors ligne)
  build = createServer((req, res) => {
    res.writeHead(200, { 'content-type': req.url.endsWith('.js') ? 'text/javascript' : 'text/html', connection: 'keep-alive' });
    res.end('<!doctype html>');
  });
  await new Promise((pret) => build.listen(0, '127.0.0.1', pret));
  relais = await relaisApplication(`http://127.0.0.1:${build.address().port}/test/`, { api: apiAvecEtat() });
});

afterEach(async () => {
  await relais.fermer();
  await new Promise((fin) => build.close(fin));
});

describe('relais des tests hors connexion', () => {
  it('ferme la connexion après chaque réponse : fichiers du build, sw.js publié, API', async () => {
    expect(FERMER).toEqual({ connection: 'close' });
    expect(await lire(`${relais.url}`)).toEqual({ statut: 200, connexion: 'close' });
    expect(await lire(`${relais.url}assets/index.js`)).toEqual({ statut: 200, connexion: 'close' });
    relais.publier('// version suivante');
    expect(await lire(`${relais.url}sw.js`)).toEqual({ statut: 200, connexion: 'close' });
    expect(await lire(`${relais.url}api/session`)).toEqual({ statut: 200, connexion: 'close' });
  });

  it('coupé : aucune réponse ; rétabli : le premier envoi aboutit aussitôt', async () => {
    expect((await lire(relais.url)).statut).toBe(200);
    relais.couper();
    expect(await lire(relais.url)).toBe('echec');
    expect(await lire(`${relais.url}api/session`)).toBe('echec');
    relais.retablir();
    expect(await lire(`${relais.url}api/session`)).toEqual({ statut: 200, connexion: 'close' });
  });
});
