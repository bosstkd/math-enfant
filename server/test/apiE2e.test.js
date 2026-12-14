// API réelle des tests navigateur (server/e2e/apiE2e.js) : base choisie, repli en mémoire signalé, routes réelles.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { profilDepuisCle } from '../../partage/profil.js';
import { PORT_API_E2E, demarrerApiE2e, preparerBase } from '../e2e/apiE2e.js';

const racine = join(import.meta.dirname, '..', '..');
const echec = async () => {
  throw new Error('mongod introuvable');
};

describe('API e2e : base des tests', () => {
  it('base fournie (MONGODB_URI_E2E) utilisée telle quelle, sans lancer de mongod', async () => {
    const lancerMongo = vi.fn();
    const base = await preparerBase({ uri: 'mongodb://hote:27017/e2e', lancerMongo });
    expect(base.uri).toBe('mongodb://hote:27017/e2e');
    expect(lancerMongo).not.toHaveBeenCalled();
  });

  it('mongod temporaire sinon', async () => {
    const arreter = vi.fn();
    const base = await preparerBase({ lancerMongo: async () => ({ uri: 'mongodb://127.0.0.1:1/x', arreter }) });
    expect(base).toMatchObject({ uri: 'mongodb://127.0.0.1:1/x', nature: expect.stringMatching(/mongod temporaire/) });
  });

  it('mongod impossible : repli en mémoire avec avertissement, ou échec si E2E_MONGO_OBLIGATOIRE', async () => {
    const journal = vi.fn();
    expect(await preparerBase({ lancerMongo: echec, journal })).toBeNull();
    expect(journal).toHaveBeenCalledWith(expect.stringMatching(/^AVERTISSEMENT : .*dépôt en mémoire/));
    await expect(preparerBase({ lancerMongo: echec, obligatoire: true })).rejects.toThrow(/E2E_MONGO_OBLIGATOIRE=1/);
  });
});

describe('API e2e : application réelle', () => {
  it('routes de production (santé, clé du profil, progression) sur le port choisi', async () => {
    const api = await demarrerApiE2e({ port: 0, lancerMongo: echec, journal: () => {} });
    try {
      const url = (chemin) => `http://127.0.0.1:${api.port}${chemin}`;
      expect(await (await fetch(url('/api/sante'))).json()).toMatchObject({ statut: 'ok' });
      const cle = 'b'.repeat(64);
      const profil = profilDepuisCle(cle);
      const entetes = { 'Content-Type': 'application/json', 'X-Cle-Parent': cle };
      const put = await fetch(url(`/api/profils/${profil}/progression/addition`), {
        method: 'PUT',
        headers: entetes,
        body: JSON.stringify({ niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } }),
      });
      expect(put.status).toBe(200);
      const lu = await (await fetch(url(`/api/profils/${profil}/progression`), { headers: entetes })).json();
      expect(lu.niveaux.addition).toBe(2);
      expect((await fetch(url(`/api/profils/${profil}/progression`))).status).toBe(401);
    } finally {
      await api.arreter();
    }
  });

  it('même port que celui relayé par Playwright (client/playwright.config.js)', () => {
    const config = readFileSync(join(racine, 'client/playwright.config.js'), 'utf8');
    expect(config).toContain(`export const PORT_API = ${PORT_API_E2E};`);
    expect(config).toContain("export const COMMANDE_API = 'node ../server/e2e/apiE2e.js';");
  });
});
