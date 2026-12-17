// Contrôle de santé du service « mongo » (docker-compose.test.yml, image mongo:4.4.29) EXÉCUTÉ pour de vrai,
// sans Docker : la commande du healthcheck (shell « mongo » de MongoDB 4.4) est lue dans le fichier Compose et
// lancée contre un vrai mongod 4.4 (binaires de scripts/preparer-mongo-binaires.sh, variable MONGO_BINAIRES), puis
// contre une base arrêtée. Sans ces binaires : sauté avec avertissement ; MONGO_SANTE_OBLIGATOIRE=1 → échec.
// Seule adaptation : « --port » ajouté (dans le conteneur, le shell vise le port par défaut 27017 du même conteneur).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { imageMongoFigee } from './versionMongo.js';
import { DELAI_SCRIPTS_MS } from './delaisScripts.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const service = parse(readFileSync(join(racine, 'docker-compose.test.yml'), 'utf8')).services.mongo;
const bin = process.env.MONGO_BINAIRES;
const disponible = Boolean(bin) && existsSync(join(bin, 'mongo')) && existsSync(join(bin, 'mongod'));
const obligatoire = process.env.MONGO_SANTE_OBLIGATOIRE === '1';

/** Durée Compose (« 5s », « 1m30s ») en millisecondes. */
export function dureeCompose(texte) {
  const morceaux = [...String(texte).matchAll(/(\d+)(ms|s|m|h)/g)];
  if (morceaux.length === 0) throw new Error(`durée Compose illisible : ${texte}`);
  const unites = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };
  return morceaux.reduce((total, [, n, u]) => total + Number(n) * unites[u], 0);
}

/** Commande du healthcheck (forme ["CMD", programme, ...args]) → [programme, ...args]. */
export function commandeSante(test) {
  if (!Array.isArray(test) || test[0] !== 'CMD' || test.length < 2) throw new Error(`healthcheck inattendu : ${JSON.stringify(test)}`);
  return test.slice(1);
}

const portLibre = () =>
  new Promise((resoudre, rejeter) => {
    const s = createServer().once('error', rejeter).listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resoudre(port));
    });
  });

const ouvert = (port) =>
  new Promise((resoudre) => {
    const prise = connect({ host: '127.0.0.1', port });
    prise.once('connect', () => { prise.destroy(); resoudre(true); });
    prise.once('error', () => resoudre(false));
  });

/** Arrête mongod et attend sa sortie réelle : effacer son dossier pendant qu'il y écrit encore donne ENOTEMPTY. */
const arreter = (processus) =>
  new Promise((resoudre) => {
    if (!processus || processus.exitCode !== null || processus.signalCode !== null) { resoudre(); return; }
    processus.once('exit', () => resoudre());
    processus.kill();
  });

describe('commande du contrôle de santé de mongo (lecture)', () => {
  it('image mongo:4.4.29, client « mongo », délais lisibles', () => {
    expect(service.image).toBe(imageMongoFigee());
    const [programme, ...args] = commandeSante(service.healthcheck.test);
    expect(programme).toBe('mongo');
    expect(args).toEqual(['--quiet', '--eval', "db.adminCommand('ping')"]);
    expect(dureeCompose(service.healthcheck.timeout)).toBe(5000);
    expect(dureeCompose('1m30s')).toBe(90_000);
    expect(() => commandeSante(['CMD-SHELL', 'x'])).toThrow(/inattendu/);
  });

  it.skipIf(disponible || obligatoire)('binaires MongoDB 4.4 absents : exécution réelle sautée (avertissement)', () => {
    console.warn('AVERTISSEMENT : MONGO_BINAIRES absent (scripts/preparer-mongo-binaires.sh) : contrôle de santé de mongo non exécuté ici.');
  });

  it.runIf(!disponible && obligatoire)('MONGO_SANTE_OBLIGATOIRE=1 : binaires MongoDB 4.4 exigés', () => {
    expect.fail(`MONGO_BINAIRES (${bin ?? 'absent'}) ne contient pas mongo et mongod : lancer scripts/preparer-mongo-binaires.sh`);
  });
});

describe.skipIf(!disponible)('contrôle de santé de mongo exécuté contre un vrai mongod 4.4', () => {
  let mongod;
  let port;
  let dossier;
  const [programme, ...args] = disponible ? commandeSante(service.healthcheck.test) : [];
  const delai = disponible ? dureeCompose(service.healthcheck.timeout) : 0;
  const sonder = (p) => {
    const debut = Date.now();
    const r = spawnSync(join(bin, programme), [...args, '--port', String(p)], { encoding: 'utf8', timeout: delai });
    return { ...r, duree: Date.now() - debut };
  };

  beforeAll(async () => {
    dossier = mkdtempSync(join(tmpdir(), 'mongo-sante-'));
    port = await portLibre();
    mongod = spawn(join(bin, 'mongod'), ['--dbpath', dossier, '--port', String(port), '--bind_ip', '127.0.0.1'], { stdio: 'ignore' });
    const fin = Date.now() + 30_000;
    while (!(await ouvert(port))) {
      if (mongod.exitCode !== null) throw new Error(`mongod 4.4 arrêté (code ${mongod.exitCode})`);
      if (Date.now() > fin) throw new Error('mongod 4.4 injoignable après 30 s');
      await new Promise((r) => { setTimeout(r, 200); });
    }
  }, DELAI_SCRIPTS_MS);

  afterAll(async () => {
    await arreter(mongod);
    rmSync(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, DELAI_SCRIPTS_MS);

  it('binaires de la version de l’image (4.4)', () => {
    expect(spawnSync(join(bin, 'mongod'), ['--version'], { encoding: 'utf8' }).stdout).toMatch(/db version v4\.4\./);
    expect(spawnSync(join(bin, programme), ['--version'], { encoding: 'utf8' }).stdout).toMatch(/shell version v4\.4\./);
  });

  it('base démarrée : la commande du healthcheck réussit (code 0, ping ok) dans son délai', () => {
    const r = sonder(port);
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    expect(r.stdout).toMatch(/"ok" : 1/);
    expect(r.duree).toBeLessThan(delai);
  });

  it('base arrêtée : la commande échoue (code ≠ 0) avant son délai → service « unhealthy »', async () => {
    const r = sonder(await portLibre());
    expect(r.error).toBeUndefined();
    expect(r.status).not.toBe(0);
    expect(r.duree).toBeLessThan(delai);
  });
});

// Scripts JavaScript du client « mongo » 4.4 (création du compte de mongo/demarrer-mongo.sh, suppression du compte de
// scripts/verifier-compose-devpilot.sh, requête sans identifiants) EXÉCUTÉS contre un vrai mongod 4.4 --auth : ils
// n'emploient que des fonctions de ce client (_getEnv, cat), sans le shell moderne absent de l'image mongo:4.4.29.
describe.skipIf(!disponible)('scripts du client mongo exécutés contre un vrai mongod 4.4 --auth', () => {
  let mongod;
  let port;
  let dossier;
  const utilisateur = 'maths-en-jouant';
  const motDePasse = 'valeur-fictive-mot-de-passe-mongo';
  const extraire = (fichier, debut, fin) => {
    const texte = readFileSync(join(racine, fichier), 'utf8');
    const i = texte.indexOf(debut);
    expect(i, `${fichier} : « ${debut} »`).toBeGreaterThanOrEqual(0);
    return texte.slice(i + debut.length, texte.indexOf(fin, i + debut.length));
  };
  const client = (base, js, env = {}) =>
    spawnSync(join(bin, 'mongo'), [base, '--port', String(port), '--quiet', '--eval', js], {
      encoding: 'utf8',
      timeout: DELAI_SCRIPTS_MS,
      env: { ...process.env, MONGO_INITDB_ROOT_USERNAME: utilisateur, MONGO_INITDB_ROOT_PASSWORD: motDePasse, ...env },
    });
  const creation = disponible ? extraire('mongo/demarrer-mongo.sh', "mongo admin --quiet --eval '", "' || true") : '';
  const requeteAnonyme = "db.getSiblingDB(\"maths-en-jouant\").progressions.countDocuments()";

  const lancer = async () => {
    mongod = spawn(join(bin, 'mongod'), ['--auth', '--dbpath', dossier, '--port', String(port), '--bind_ip', '127.0.0.1'], { stdio: 'ignore' });
    const fin = Date.now() + 30_000;
    while (!(await ouvert(port))) {
      if (mongod.exitCode !== null) throw new Error(`mongod 4.4 arrêté (code ${mongod.exitCode})`);
      if (Date.now() > fin) throw new Error('mongod 4.4 injoignable après 30 s');
      await new Promise((r) => { setTimeout(r, 200); });
    }
  };

  beforeAll(async () => {
    dossier = mkdtempSync(join(tmpdir(), 'mongo-auth-'));
    port = await portLibre();
    await lancer();
  }, DELAI_SCRIPTS_MS);

  afterAll(async () => {
    await arreter(mongod);
    rmSync(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, DELAI_SCRIPTS_MS);

  it('demarrer-mongo.sh : compte créé (exception localhost) avec les identifiants lus dans l’environnement', () => {
    expect(creation).toContain('_getEnv("MONGO_INITDB_ROOT_PASSWORD")');
    const r = client('admin', creation);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('compte administrateur créé');
    const auth = client('admin', `print(db.auth("${utilisateur}", _getEnv("MONGO_INITDB_ROOT_PASSWORD")))`);
    expect(auth.stdout.trim()).toBe('1');
    expect(client('admin', creation).stdout).toContain('Compte administrateur déjà présent.');
  });

  it('verifier-compose-devpilot.sh : requête sans identifiants refusée, puis compte supprimé (mot de passe lu par cat)', async () => {
    const refus = client('admin', requeteAnonyme);
    expect(refus.status).not.toBe(0);
    expect(readFileSync(join(racine, 'scripts/verifier-compose-devpilot.sh'), 'utf8')).toContain(`dc exec -T mongo mongo --quiet --eval '${requeteAnonyme}'`);
    const fichier = join(dossier, 'mongo-motdepasse');
    writeFileSync(fichier, `${motDePasse}\n`);
    const suppression = extraire('scripts/verifier-compose-devpilot.sh', "dc exec -T mongo mongo admin --quiet --eval '", "' >/dev/null").replace(
      '/secrets/mongo-motdepasse',
      fichier,
    );
    const r = client('admin', suppression);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    // Base existante sans compte puis « restart mongo » : l'exception localhost permet de nouveau la création.
    await arreter(mongod);
    await lancer();
    expect(client('admin', creation).stdout).toContain('compte administrateur créé');
  }, DELAI_SCRIPTS_MS);
});
