// API réelle des tests navigateur (server/e2e/apiE2e.js) : base choisie, repli en mémoire signalé, routes réelles.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ouvrirSession } from './session.js';
import { describe, expect, it, vi } from 'vitest';
import { profilDepuisCle } from '../../partage/profil.js';
import { PORT_API_E2E, demarrerApiE2e, preparerBase, verifierVersionServeur } from '../e2e/apiE2e.js';
import { VERSION_MONGO, echecBibliotheque, lancerMongoTemporaire, messageBinaireImpossible } from '../e2e/mongoTemporaire.js';
import { versionMongoProduction } from './versionMongo.js';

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

  it('libssl1.1 absente : échec en français demandant MONGODB_URI_E2E, même sans E2E_MONGO_OBLIGATOIRE', async () => {
    const libssl = new Error('Instance failed to start because a library is missing or cannot be opened: "libcrypto.so.1.1"');
    const creer = async () => {
      throw libssl;
    };
    const journal = vi.fn();
    const lancerMongo = () => lancerMongoTemporaire({ variable: 'MONGODB_URI_E2E', creer });
    const echecBase = preparerBase({ lancerMongo, journal });
    await expect(echecBase).rejects.toThrow(/ne peut pas démarrer .*libssl1\.1 absente.*Fournissez MONGODB_URI_E2E vers le conteneur mongo 4\.4/);
    expect(journal).not.toHaveBeenCalled();
  });
});

// Story #217 : job CI e2e sur le conteneur mongo:4.4.29 (MONGODB_URI_E2E) ; version lue par buildInfo, affichée
// dans le journal et exigée en « 4.4. » avant que l'API n'écoute (sinon toute la suite Playwright échoue).
describe('API e2e : version du serveur MongoDB réellement utilisé (buildInfo)', () => {
  const base = (version) => ({ command: vi.fn(async () => ({ version })) });

  it('buildInfo commençant par « 4.4. » : accepté et affiché dans le journal', async () => {
    const db = base('4.4.29');
    const journal = vi.fn();
    expect(await verifierVersionServeur(db, journal)).toBe('4.4.29');
    expect(db.command).toHaveBeenCalledWith({ buildInfo: 1 });
    expect(journal).toHaveBeenCalledWith('Serveur MongoDB des tests e2e : 4.4.29 (buildInfo)');
  });

  it.each(['8.0.4', '4.2.25', '4.40.1'])('autre version (%s) : échec, l’API ne démarre pas', async (version) => {
    await expect(verifierVersionServeur(base(version), () => {})).rejects.toThrow(new RegExp(`MongoDB ${version.replaceAll('.', '\\.')} au lieu d'un serveur 4\\.4`));
  });

  it('contrôle appelé par demarrerApiE2e dès la connexion à une base réelle', () => {
    const code = readFileSync(join(racine, 'server/e2e/apiE2e.js'), 'utf8');
    expect(code.indexOf('await verifierVersionServeur(db')).toBeGreaterThan(code.indexOf('await connecter(base.uri)'));
    expect(code.indexOf('await verifierVersionServeur(db')).toBeLessThan(code.indexOf('creerDepotMongo(db)'));
  });
});

describe('mongod temporaire figé en MongoDB 4.4.29 (e2e/mongoTemporaire.js)', () => {
  it('version = FROM de mongo/Dockerfile, demandée explicitement à mongodb-memory-server (et dans server/package.json)', async () => {
    expect(VERSION_MONGO).toBe(versionMongoProduction());
    const creer = vi.fn(async () => ({ getUri: (b) => `mongodb://127.0.0.1:1/${b}`, stop: async () => {} }));
    const base = await lancerMongoTemporaire({ base: 'x', creer });
    expect(creer).toHaveBeenCalledWith({ binary: { version: VERSION_MONGO } });
    expect(base.uri).toBe('mongodb://127.0.0.1:1/x');
    const paquet = JSON.parse(readFileSync(join(racine, 'server/package.json'), 'utf8'));
    expect(paquet.config.mongodbMemoryServer.version).toBe(VERSION_MONGO);
  });

  it('reconnaît l’échec faute de libssl1.1 ; les autres erreurs sont transmises telles quelles', async () => {
    expect(echecBibliotheque(new Error('Instance failed to start because a library is missing or cannot be opened: "libcrypto.so.1.1"'))).toBe(true);
    expect(echecBibliotheque(new Error('mongod: error while loading shared libraries: libssl.so.1.1'))).toBe(true);
    expect(echecBibliotheque(new Error('getaddrinfo ENOTFOUND fastdl.mongodb.org'))).toBe(false);
    const reseau = new Error('getaddrinfo ENOTFOUND fastdl.mongodb.org');
    await expect(lancerMongoTemporaire({ creer: async () => { throw reseau; } })).rejects.toBe(reseau);
    expect(messageBinaireImpossible('MONGODB_URI_TEST', new Error('x'))).toMatch(/Fournissez MONGODB_URI_TEST vers le conteneur mongo 4\.4/);
  });
});

describe('API e2e : application réelle', () => {
  it('routes de production (santé, clé du profil, progression) sur le port choisi', async () => {
    const api = await demarrerApiE2e({ port: 0, lancerMongo: echec, journal: () => {} });
    try {
      const url = (chemin) => `http://127.0.0.1:${api.port}${chemin}`;
      expect(await (await fetch(url('/api/sante'))).json()).toMatchObject({ statut: 'ok' });
      // compte parent + session exigés (story #255), en plus de la clé du profil
      expect((await fetch(url(`/api/profils/${profilDepuisCle('b'.repeat(64))}/progression`))).status).toBe(401);
      const cookie = await ouvrirSession(`http://127.0.0.1:${api.port}`);
      const cle = 'b'.repeat(64);
      const profil = profilDepuisCle(cle);
      const entetes = { 'Content-Type': 'application/json', 'X-Cle-Parent': cle, cookie };
      const put = await fetch(url(`/api/profils/${profil}/progression/addition`), {
        method: 'PUT',
        headers: entetes,
        body: JSON.stringify({ niveau: 2, serie: { niveau: 1, bonnes: 5, numero: 1 } }),
      });
      expect(put.status).toBe(200);
      const lu = await (await fetch(url(`/api/profils/${profil}/progression`), { headers: entetes })).json();
      expect(lu.niveaux.addition).toBe(2);
      expect((await fetch(url(`/api/profils/${profil}/progression`), { headers: { cookie } })).status).toBe(401);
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
