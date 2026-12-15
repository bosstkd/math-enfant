// Réseau interne du conteneur « tests » (docker-compose.test.yml, réseau « interne » internal: true) réellement
// coupé d'Internet : exécuté dans ce conteneur seulement (RESEAU_INTERNE_OBLIGATOIRE=1), ailleurs sauté.
// Toute la suite Vitest tourne dans ce même conteneur : si ce test passe ET la suite passe, aucun test n'a besoin
// d'Internet (preuve par exécution, plus seulement par lecture du code).
import { lookup } from 'node:dns/promises';
import { connect, createServer } from 'node:net';
import { describe, expect, it } from 'vitest';

const ACTIF = process.env.RESEAU_INTERNE_OBLIGATOIRE === '1';
const DELAI_MS = 3_000;

// Adresses publiques stables (résolveurs DNS publics, registre npm, GitHub) : aucune ne doit répondre.
export const ADRESSES_PUBLIQUES = [
  ['1.1.1.1', 443],
  ['8.8.8.8', 53],
  ['9.9.9.9', 443],
];
export const NOMS_PUBLICS = ['registry.npmjs.org', 'github.com', 'fastdl.mongodb.org'];

/** Tente une connexion TCP : « joignable », ou « injoignable » (erreur, ou délai dépassé). */
export function sonder(hote, port, delai = DELAI_MS) {
  return new Promise((resoudre) => {
    const prise = connect({ host: hote, port });
    const fin = (etat) => {
      prise.destroy();
      resoudre(etat);
    };
    prise.setTimeout(delai, () => fin('injoignable'));
    prise.once('connect', () => fin('joignable'));
    prise.once('error', () => fin('injoignable'));
  });
}

describe.skipIf(!ACTIF)('Réseau du conteneur « tests » : interne, sans Internet', () => {
  it('les services du réseau interne répondent (MongoDB) : le réseau fonctionne', async () => {
    const { hostname, port } = new URL(process.env.MONGODB_URI_TEST);
    expect(await sonder(hostname, Number(port || 27017))).toBe('joignable');
  });

  it.each(ADRESSES_PUBLIQUES)('adresse publique %s:%i injoignable', async (hote, port) => {
    expect(await sonder(hote, port)).toBe('injoignable');
  });

  it.each(NOMS_PUBLICS)('%s : non résolu, ou résolu mais injoignable', async (nom) => {
    let adresse = null;
    try {
      ({ address: adresse } = await lookup(nom));
    } catch {
      return; // DNS externe coupé lui aussi
    }
    expect(await sonder(adresse, 443)).toBe('injoignable');
  });
});

describe('sonder (hors conteneur)', () => {
  it('port local fermé → injoignable, sans attendre le délai', async () => {
    const debut = Date.now();
    expect(await sonder('127.0.0.1', 1, 2_000)).toBe('injoignable');
    expect(Date.now() - debut).toBeLessThan(2_000);
  });

  it('port local ouvert → joignable', async () => {
    const serveur = createServer((prise) => prise.end());
    await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
    try {
      expect(await sonder('127.0.0.1', serveur.address().port)).toBe('joignable');
    } finally {
      serveur.close();
    }
  });
});
