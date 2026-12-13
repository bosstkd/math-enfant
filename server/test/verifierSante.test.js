// Contrôle de santé utilisé par Docker Compose (service « api »).
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { creerApp } from '../src/app.js';
import { verifierSante } from '../src/verifierSante.js';

const serveurs = [];
afterEach(() => {
  while (serveurs.length) serveurs.pop().close();
});

/** Démarre l'API sur un port libre, avec l'état de base donné. */
function demarrer(base) {
  return new Promise((resoudre) => {
    const serveur = creerApp({ etatBase: async () => base, obtenirDepot: () => null }).listen(0, '127.0.0.1', () =>
      resoudre(serveur.address().port),
    );
    serveurs.push(serveur);
  });
}

describe('verifierSante', () => {
  it('prêt quand l’API répond et que MongoDB est connecté', async () => {
    expect(await verifierSante({ port: await demarrer(true) })).toBe(true);
  });

  it('pas prêt tant que MongoDB n’est pas connecté', async () => {
    expect(await verifierSante({ port: await demarrer(false) })).toBe(false);
  });

  it('sans base configurée : l’API seule suffit', async () => {
    expect(await verifierSante({ port: await demarrer(false), exigerBase: false })).toBe(true);
  });

  it('API injoignable ou en erreur : pas prêt', async () => {
    expect(await verifierSante({ obtenir: async () => { throw new Error('ECONNREFUSED'); } })).toBe(false);
    expect(await verifierSante({ obtenir: async () => ({ ok: false }) })).toBe(false);
  });

  it('lancé en commande : code 0 si prêt, 1 sinon (lit PORT et MONGODB_URI)', async () => {
    const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'verifierSante.js');
    const port = await demarrer(false);
    const lancer = (env) =>
      // Asynchrone : le serveur de test doit pouvoir répondre pendant l'exécution.
      new Promise((r) => spawn(process.execPath, [script], { env: { PATH: process.env.PATH, ...env } }).on('exit', r));
    expect(await lancer({ PORT: String(port) })).toBe(0);
    expect(await lancer({ PORT: String(port), MONGODB_URI: 'mongodb://mongo:27017/x' })).toBe(1);
  });
});
