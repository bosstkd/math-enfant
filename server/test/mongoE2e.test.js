// Story #217 : job CI « e2e » sur le conteneur mongo:4.4.29 (scripts/mongo-e2e.sh + docker-compose.e2e.yml),
// MONGODB_URI_E2E et E2E_MONGO_OBLIGATOIRE=1 ; version du serveur affichée. Script exécuté avec docker simulé.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { versionImage, versionMongoProduction } from './versionMongo.js';

const racine = join(import.meta.dirname, '..', '..');
const lire = (chemin) => readFileSync(join(racine, chemin), 'utf8');
const temporaires = [];
afterEach(() => {
  while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true });
});

// docker simulé : SANTE (healthy), VERSION (4.4.29), UP_CODE (0) ; chaque appel journalisé.
const DOCKER = `#!/usr/bin/env bash
echo "docker $*" >> "$(dirname "$0")/journal.log"
case "$*" in
  *" up "*) exit "\${UP_CODE:-0}" ;;
  *" ps -q mongo") echo c0ffee ;;
  "inspect "*) echo "\${SANTE:-healthy}" ;;
  *" exec -T mongo mongo --quiet --eval db.version()") printf '%s\\r\\n' "\${VERSION-4.4.29}" ;;
esac
exit 0
`;

function lancer(args, env = {}) {
  const bin = mkdtempSync(join(tmpdir(), 'maths-mongo-e2e-'));
  temporaires.push(bin);
  writeFileSync(join(bin, 'docker'), DOCKER);
  chmodSync(join(bin, 'docker'), 0o755);
  writeFileSync(join(bin, 'journal.log'), '');
  const r = spawnSync('bash', [join(racine, 'scripts/mongo-e2e.sh'), ...args], {
    encoding: 'utf8',
    env: { PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME, ...env },
  });
  const appels = readFileSync(join(bin, 'journal.log'), 'utf8').trim().split('\n').filter(Boolean);
  return { r, appels };
}

const COMPOSE = 'docker compose -p lmej-e2e -f docker-compose.test.yml -f docker-compose.e2e.yml';

describe('scripts/mongo-e2e.sh (MongoDB 4.4.29 du job CI e2e, docker simulé)', () => {
  it('demarrer : mongo seul attendu healthy, version 4.4.x affichée, adresse MONGODB_URI_E2E affichée', () => {
    const { r, appels } = lancer(['demarrer']);
    expect(r.status, r.stderr).toBe(0);
    expect(appels).toEqual([
      `${COMPOSE} up --detach --wait mongo`,
      `${COMPOSE} ps -q mongo`,
      'docker inspect --format {{.State.Health.Status}} c0ffee',
      `${COMPOSE} exec -T mongo mongo --quiet --eval db.version()`,
    ]);
    expect(r.stdout).toContain('Service mongo : healthy');
    expect(r.stdout).toContain('Version du serveur MongoDB (db.version()) : 4.4.29\n');
    expect(r.stdout).toContain('MONGODB_URI_E2E=mongodb://127.0.0.1:27018/maths-en-jouant-e2e');
  });

  it('PORT_MONGO_E2E change le port de l’adresse', () => {
    expect(lancer(['demarrer'], { PORT_MONGO_E2E: '27555' }).r.stdout).toContain('MONGODB_URI_E2E=mongodb://127.0.0.1:27555/');
  });

  it.each([
    [{ VERSION: '8.0.4' }, /version 8\.0\.4 au lieu de 4\.4\.x/],
    [{ VERSION: '' }, /version inconnue au lieu de 4\.4\.x/],
    [{ SANTE: 'unhealthy' }, /santé : unhealthy/],
    [{ UP_CODE: '1' }, /démarrage ou healthcheck en échec/],
  ])('échec (%o) : code 1, service mongo nommé, état et logs affichés', (env, motif) => {
    const { r, appels } = lancer(['demarrer'], { ...env, GITHUB_ACTIONS: 'true' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^ÉCHEC : service mongo \(/m);
    expect(r.stderr).toMatch(motif);
    expect(r.stdout).toContain('::error title=mongo-e2e::ÉCHEC : service mongo');
    expect(appels.slice(-2)).toEqual([`${COMPOSE} ps --all`, `${COMPOSE} logs --no-color --tail=50 mongo`]);
  });

  it('arreter : down -v --remove-orphans du seul projet lmej-e2e ; argument inconnu : code 2', () => {
    const { r, appels } = lancer(['arreter']);
    expect(r.status).toBe(0);
    expect(appels).toEqual([`${COMPOSE} down -v --remove-orphans`]);
    expect(lancer([]).r.status).toBe(2);
  });
});

describe('docker-compose.e2e.yml : mongo de docker-compose.test.yml publié sur la boucle locale', () => {
  const surcharge = parse(lire('docker-compose.e2e.yml'));

  it('ne touche que le service mongo (même image 4.4.29, même healthcheck), port publié sur 127.0.0.1 seulement', () => {
    expect(Object.keys(surcharge.services)).toEqual(['mongo']);
    const { mongo } = surcharge.services;
    expect(mongo.image).toBeUndefined();
    expect(mongo.healthcheck).toBeUndefined();
    expect(versionImage(parse(lire('docker-compose.test.yml')).services.mongo.image)).toBe(versionMongoProduction());
    expect(mongo.ports).toEqual(['127.0.0.1:${PORT_MONGO_E2E:-27018}:27017']);
    expect(surcharge.networks.publie?.internal).toBeUndefined();
    expect(mongo.volumes).toBeUndefined();
  });

  it('PORT_MONGO_E2E listé dans .env.example avec la même valeur par défaut', () => {
    expect(lire('.env.example')).toMatch(/^PORT_MONGO_E2E=27018$/m);
  });
});

describe('.github/workflows/ci.yml : job e2e sur le conteneur mongo 4.4.29', () => {
  const ci = parse(lire('.github/workflows/ci.yml'));
  const etapes = ci.jobs.e2e.steps;
  const indice = (run) => etapes.findIndex((e) => e.run === run);

  it('conteneur démarré avant Playwright, arrêté toujours après', () => {
    const demarrage = indice('bash ../scripts/mongo-e2e.sh demarrer');
    const playwright = indice('npm run test:e2e');
    const arret = indice('bash ../scripts/mongo-e2e.sh arreter');
    expect(demarrage).toBeGreaterThan(-1);
    expect(playwright).toBeGreaterThan(demarrage);
    expect(arret).toBeGreaterThan(playwright);
    expect(etapes[arret].if).toBe('always()');
  });

  it('Playwright : MONGODB_URI_E2E vers ce conteneur et E2E_MONGO_OBLIGATOIRE=1 (jamais de repli en mémoire)', () => {
    const { env } = etapes[indice('npm run test:e2e')];
    expect(env.E2E_MONGO_OBLIGATOIRE).toBe('1');
    expect(env.MONGODB_URI_E2E).toBe('mongodb://127.0.0.1:27018/maths-en-jouant-e2e');
    // Même adresse que celle affichée par le script avec la valeur par défaut de PORT_MONGO_E2E.
    expect(lancer(['demarrer']).r.stdout).toContain(`MONGODB_URI_E2E=${env.MONGODB_URI_E2E}\n`);
    expect(ci.jobs.e2e.env?.PORT_MONGO_E2E).toBeUndefined();
  });

  it('plus de mongod temporaire dans ce job (preparer-mongodb.sh) : la base est le conteneur', () => {
    expect(JSON.stringify(etapes)).not.toContain('preparer-mongodb.sh');
  });
});
