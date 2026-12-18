// Déploiement Docker Compose : port de l'API paramétrable de bout en bout et identifiants MongoDB partagés.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { DIGEST_MONGO, digestImage, imageMongoFigee, versionImage, versionMongoProduction } from './versionMongo.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (chemin) => readFileSync(join(racine, chemin), 'utf8');
const COMPOSE = ['docker-compose.yml', 'docker-compose.devpilot.yml'];

/** Bloc YAML d'un service (lignes indentées sous « nom: »). */
function service(contenu, nom) {
  const m = new RegExp(`^  ${nom}:\\n((?:    .*\\n|\\s*\\n)*)`, 'm').exec(contenu);
  return m?.[1] ?? '';
}

/** Reproduit l'envsubst de l'image nginx : seules les variables définies et filtrées sont remplacées. */
function envsubstNginx(modele, env, filtre) {
  return modele.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (tout, nom) => (nom in env && filtre.test(nom) ? env[nom] : tout));
}

const ENV_DOCKERFILE = Object.fromEntries(
  [...lire('client/Dockerfile').matchAll(/\b(API_[A-Z_]+|NGINX_ENVSUBST_FILTER)=(\S+)/g)].map((m) => [m[1], m[2]]),
);

describe('nginx.conf (modèle)', () => {
  const modele = lire('client/nginx.conf');

  it('ne fige plus api:3000 : hôte et port viennent de l’environnement', () => {
    expect(modele).not.toMatch(/api:3000/);
    expect(modele).toMatch(/set \$relais_api http:\/\/\$\{API_HOTE\}:\$\{API_PORT\};/);
  });

  it('adresse de l’API relue par le DNS : resolver + proxy_pass sur variable (jamais d’hôte figé au démarrage)', () => {
    // Constaté en CI (job compose-devpilot) : après « restart api », l'API change d'adresse IP sur le réseau
    // Compose ; un proxy_pass à hôte fixe relayait vers l'ancienne (502 « Connection refused »).
    const actif = modele.replace(/#.*$/gm, '');
    expect(actif).toMatch(/^\s*resolver \$\{API_RESOLVEUR\} valid=\d+s ipv6=off;$/m);
    const proxys = [...actif.matchAll(/proxy_pass\s+([^;]+);/g)].map((m) => m[1]);
    expect(proxys).toEqual(['$relais_api']);
  });

  it('le Dockerfile installe le modèle et fixe les défauts api:3000 et le filtre API_', () => {
    const dockerfile = lire('client/Dockerfile');
    expect(dockerfile).toMatch(/COPY client\/nginx\.conf \/etc\/nginx\/templates\/default\.conf\.template/);
    expect(dockerfile).not.toMatch(/conf\.d\/default\.conf\s*$/m);
    expect(ENV_DOCKERFILE).toEqual({ API_HOTE: 'api', API_PORT: '3000', API_RESOLVEUR: '127.0.0.11', NGINX_ENVSUBST_FILTER: '^API_' });
  });

  it('substitution : port choisi relayé, variables nginx ($host…) intactes', () => {
    const filtre = new RegExp(ENV_DOCKERFILE.NGINX_ENVSUBST_FILTER);
    const env = { ...ENV_DOCKERFILE, API_PORT: '4000', host: 'piège' };
    const conf = envsubstNginx(modele, env, filtre);
    expect(conf).toContain('set $relais_api http://api:4000;');
    expect(conf).toContain('resolver 127.0.0.11 valid=10s ipv6=off;');
    expect(conf).toContain('proxy_pass $relais_api;');
    expect(conf).toContain('proxy_set_header Host $host;');
    // story #255 : protocole d'un relais HTTPS amont transmis à l'API (cookie de session Secure en HTTPS)
    expect(conf).toMatch(/^map \$http_x_forwarded_proto \$protocole_client \{\n  default \$http_x_forwarded_proto;\n  "" \$scheme;\n\}$/m);
    expect(conf).toContain('proxy_set_header X-Forwarded-Proto $protocole_client;');
    expect(conf).toContain('$proxy_add_x_forwarded_for');
    expect(envsubstNginx(modele, ENV_DOCKERFILE, filtre)).toContain('set $relais_api http://api:3000;');
    expect(envsubstNginx(modele, ENV_DOCKERFILE, filtre)).not.toMatch(/\$\{API_/);
  });
});

describe('nginx.conf : application installable (story #244)', () => {
  const actif = lire('client/nginx.conf').replace(/#.*$/gm, '');
  // Contenu d'un bloc « location = <chemin> { … } » (jusqu'à l'accolade fermante en début de ligne indentée).
  const bloc = (chemin) => {
    const debut = actif.indexOf(`location = ${chemin} {`);
    return debut < 0 ? undefined : actif.slice(debut, actif.indexOf('\n  }', debut));
  };

  it('manifeste servi à la racine avec le type application/manifest+json', () => {
    const manifeste = bloc('/manifest.webmanifest');
    expect(manifeste).toBeDefined();
    expect(manifeste).toMatch(/types \{\s*\}/);
    expect(manifeste).toMatch(/default_type application\/manifest\+json;/);
    expect(manifeste).toMatch(/try_files \$uri =404;/);
  });

  it('service worker (sw.js) servi avec Cache-Control: no-cache', () => {
    const sw = bloc('/sw.js');
    expect(sw).toBeDefined();
    expect(sw).toMatch(/add_header Cache-Control "no-cache";/);
    expect(sw).toMatch(/try_files \$uri =404;/);
  });
});

describe.each(COMPOSE)('%s', (fichier) => {
  const contenu = lire(fichier);

  it('PORT est transmis à la fois à l’API et au relais nginx', () => {
    expect(service(contenu, 'api')).toMatch(/^\s+PORT: \$\{PORT:-3000\}$/m);
    expect(service(contenu, 'web')).toMatch(/^\s+API_PORT: \$\{PORT:-3000\}$/m);
    expect(contenu).not.toMatch(/PORT: "3000"/);
  });

  it('les identifiants MongoDB sont partagés par « mongo » et « api » (mot de passe généré dans secrets-mongo)', () => {
    for (const nom of ['mongo', 'api']) {
      const bloc = service(contenu, nom);
      expect(bloc, nom).toMatch(/^\s+MONGO_INITDB_ROOT_USERNAME: \$\{MONGO_INITDB_ROOT_USERNAME:-maths-en-jouant\}$/m);
      expect(bloc, nom).toMatch(/^\s+MONGO_INITDB_ROOT_PASSWORD: \$\{MONGO_INITDB_ROOT_PASSWORD:-\}$/m);
      expect(bloc, nom).toMatch(/^\s+MONGO_INITDB_ROOT_PASSWORD_FILE: \/secrets\/mongo-motdepasse$/m);
    }
    const { services } = parse(contenu);
    expect(services.mongo.volumes).toContain('secrets-mongo:/secrets');
    expect(services.api.volumes).toEqual(['secrets-mongo:/secrets:ro']); // lecture seule côté API
    expect(services.web.volumes).toBeUndefined(); // le service exposé n'a pas accès au secret
  });

  it('MongoDB n’est pas publié hors du réseau Compose', () => {
    expect(service(contenu, 'mongo')).not.toMatch(/ports:/);
  });
});

// Interpolation de Compose (forme ${VAR:-défaut} seulement, défauts imbriqués compris, du plus intérieur au plus
// extérieur) : rend le fichier tel que « docker compose config » le verrait sur un clone neuf, sans .env.
function interpoler(texte, env = {}) {
  let avant;
  let rendu = texte;
  do {
    avant = rendu;
    rendu = rendu.replace(/\$\{([A-Z_][A-Z0-9_]*)(?::-([^${}]*))?\}/g, (_, nom, defaut) => (env[nom] ? env[nom] : (defaut ?? '')));
  } while (rendu !== avant);
  return rendu;
}

describe('docker-compose.yml : démarrage sur un clone neuf (sans .env) et rejouable', () => {
  const contenu = lire('docker-compose.yml');
  const ports = (env) => Object.fromEntries(Object.entries(parse(interpoler(contenu, env)).services).map(([n, s]) => [n, s.ports]));

  it('ports publiés du front et du serveur lus dans APP_PORT (sinon PORT_FRONT) / PORT_SERVEUR (valeurs par défaut)', () => {
    const { services } = parse(contenu);
    expect(services.web.ports).toEqual(['${APP_PORT:-${PORT_FRONT:-8080}}:8080']);
    expect(services.api.ports).toEqual(['${PORT_SERVEUR:-3000}:${PORT:-3000}']);
  });

  it('sans .env : 8080 et 3000 publiés, jamais 27017 (un mongod local sur 27017 ne gêne pas)', () => {
    expect(ports({})).toEqual({ web: ['8080:8080'], api: ['3000:3000'], mongo: undefined });
    expect(interpoler(contenu)).not.toMatch(/^\s*-\s*"?\d*:?27017/m);
  });

  it('ports choisis : appliqués sans toucher au port interne', () => {
    expect(ports({ PORT_FRONT: '18080', PORT_SERVEUR: '13000' })).toEqual({ web: ['18080:8080'], api: ['13000:3000'], mongo: undefined });
  });

  it('story #222 : APP_PORT choisit le port de l’application (prioritaire sur PORT_FRONT ; vide = PORT_FRONT)', () => {
    expect(ports({ APP_PORT: '18081' }).web).toEqual(['18081:8080']);
    expect(ports({ APP_PORT: '18081', PORT_FRONT: '18080' }).web).toEqual(['18081:8080']);
    expect(ports({ APP_PORT: '', PORT_FRONT: '18080' }).web).toEqual(['18080:8080']);
  });

  it('chaque variable a une valeur par défaut et figure dans .env.example avec une valeur fictive', () => {
    const exemple = lire('.env.example');
    for (const [, nom, defaut] of contenu.matchAll(/\$\{([A-Z_][A-Z0-9_]*)(:-[^}]*)?\}/g)) {
      expect(defaut, nom).toBeDefined();
      expect(exemple, nom).toMatch(new RegExp(`^${nom}=`, 'm'));
    }
    for (const nom of ['APP_PORT', 'PORT_FRONT']) expect(exemple).toMatch(new RegExp(`^${nom}=`, 'm')); // défaut imbriqué
    expect(exemple).toMatch(/^APP_PORT=8080$/m);
    expect(exemple).toMatch(/^PORT_FRONT=8080$/m);
    expect(exemple).toMatch(/^PORT_SERVEUR=3000$/m);
  });

  it('nom de projet libre : un second « up » sans « down » réutilise les mêmes conteneurs (aucun container_name figé)', () => {
    for (const s of Object.values(parse(contenu).services)) expect(s.container_name).toBeUndefined();
  });

  it('l’API joint MongoDB par le réseau interne (nom de service « mongo »)', () => {
    expect(parse(interpoler(contenu)).services.api.environment.MONGODB_URI).toBe('mongodb://mongo:27017/maths-en-jouant');
  });
});

describe('vite (développement)', () => {
  it('le proxy /api suit PORT', () => {
    expect(lire('client/vite.config.js')).toMatch(/process\.env\.PORT/);
  });
});

// Démarrage ordonné : chaque service attend que sa dépendance soit réellement prête (healthcheck),
// au lieu de compter sur les seuls essais de reconnexion de l'API.
describe.each(COMPOSE)('%s : healthchecks et ordre de démarrage', (fichier) => {
  const { services, volumes } = parse(lire(fichier));

  it('le YAML décrit web, api et mongo, avec des volumes nommés pour les données et le mot de passe généré', () => {
    expect(Object.keys(services).sort()).toEqual(['api', 'mongo', 'web']);
    expect(services.mongo.volumes).toEqual(['donnees-mongo:/data/db', 'secrets-mongo:/secrets']);
    expect(volumes).toHaveProperty('donnees-mongo');
    expect(volumes).toHaveProperty('secrets-mongo');
  });

  it.each([
    ['mongo', ['CMD', 'mongo', '--quiet', '--eval', "db.adminCommand('ping')"]],
    ['api', ['CMD', 'node', 'src/verifierSante.js']],
    ['web', ['CMD', 'wget', '-q', '-O', '/dev/null', 'http://127.0.0.1:8080/']],
  ])('%s a un healthcheck', (nom, commande) => {
    const sante = services[nom].healthcheck;
    expect(sante.test).toEqual(commande);
    for (const cle of ['interval', 'timeout', 'start_period']) expect(sante[cle], cle).toMatch(/^\d+s$/);
    expect(sante.retries).toBeGreaterThanOrEqual(5);
  });

  it('api attend mongo prêt, web attend api prête', () => {
    expect(services.api.depends_on).toEqual({ mongo: { condition: 'service_healthy' } });
    expect(services.web.depends_on).toEqual({ api: { condition: 'service_healthy' } });
    expect(services.mongo.depends_on).toBeUndefined();
  });

  it('aucun dossier hôte monté, ni privileged, ni network_mode host', () => {
    for (const [nom, s] of Object.entries(services)) {
      for (const v of s.volumes ?? []) expect(String(v), nom).not.toMatch(/^[./~]/);
      expect(s.privileged, nom).toBeUndefined();
      expect(s.network_mode, nom).toBeUndefined();
    }
  });
});

describe('docker-compose.devpilot.yml (environnement DevPilot)', () => {
  const { services } = parse(lire('docker-compose.devpilot.yml'));

  it('web : construit avec le préfixe, port 8080 exposé, aucun port publié', () => {
    expect(services.web.build).toEqual({
      context: '.',
      dockerfile: 'client/Dockerfile',
      args: { BASE_HREF: '/test/les-maths-en-jouant/' },
    });
    expect(services.web.expose).toEqual(['8080']);
    for (const s of Object.values(services)) expect(s.ports).toBeUndefined();
  });
});

describe('Dockerfiles et contrôles de santé', () => {
  it('l’image api embarque src/ (donc src/verifierSante.js) et lance node', () => {
    const dockerfile = lire('server/Dockerfile');
    expect(dockerfile).toMatch(/^COPY server\/src \.\/src$/m);
    expect(dockerfile).toMatch(/^WORKDIR \/app\/server$/m);
  });

  it('référentiel commun : les deux images sont construites depuis la racine et embarquent partage/', () => {
    // server/src importe ../../partage (→ /app/partage) ; client/src/data importe ../../../partage (build).
    expect(lire('server/Dockerfile')).toMatch(/^COPY partage \/app\/partage$/m);
    expect(lire('client/Dockerfile')).toMatch(/^COPY partage \/app\/partage$/m);
    expect(lire('client/Dockerfile')).toMatch(/^WORKDIR \/app\/client$/m);
    for (const fichier of COMPOSE) {
      const { services } = parse(lire(fichier));
      expect(services.web.build, fichier).toMatchObject({ context: '.', dockerfile: 'client/Dockerfile' });
      expect(services.api.build, fichier).toEqual({ context: '.', dockerfile: 'server/Dockerfile' });
    }
  });

  it('les deux images sont construites en plusieurs étapes', () => {
    for (const f of ['client/Dockerfile', 'server/Dockerfile']) expect(lire(f).match(/^FROM /gm).length, f).toBe(2);
  });

  it('l’image web est basée sur nginx alpine (wget de busybox disponible pour le healthcheck)', () => {
    expect(lire('client/Dockerfile')).toMatch(/^FROM nginx:[\d.]+-alpine$/m);
  });
});

// Une seule version de MongoDB, 4.4.29 : production (Compose), image des tests, CI et mongod temporaire des tests
// (toute autre référence est refusée par test/referencesMongo.test.js).
describe('Version de MongoDB unique : 4.4.29', () => {
  it('source unique : FROM mongo:4.4.29@sha256:… de mongo/Dockerfile (en tête, figée par digest), construite par les deux fichiers Compose', () => {
    expect(versionMongoProduction()).toBe('4.4.29');
    expect(lire('mongo/Dockerfile').split('\n').find((l) => l.trim() && !l.startsWith('#'))).toBe(`FROM mongo:4.4.29@${DIGEST_MONGO}`);
    expect(digestImage(imageMongoFigee())).toBe(DIGEST_MONGO);
    expect(digestImage('mongo:4.4.29')).toBeNull();
    for (const fichier of COMPOSE) {
      const { services } = parse(lire(fichier));
      expect(services.mongo.build, fichier).toEqual({ context: '.', dockerfile: 'mongo/Dockerfile' });
      expect(services.mongo.image, fichier).toBeUndefined();
    }
    expect(versionImage(['mongo', '4.4'].join(':'))).toBeNull(); // tag partiel : jamais admis
    expect(versionImage(['mongo', 'latest'].join(':'))).toBeNull();
  });

  it('la CI n’a aucun MongoDB propre : seulement ceux de docker-compose.test.yml (même version)', () => {
    const ci = parse(lire('.github/workflows/ci.yml'));
    for (const [nom, job] of Object.entries(ci.jobs)) expect(job.services, nom).toBeUndefined();
    const { services } = parse(lire('docker-compose.test.yml'));
    expect(versionImage(services.mongo.image)).toBe(versionMongoProduction());
    expect(services.mongo.image).toBe(imageMongoFigee());
  });

  it('story #219 : toute image mongo du dépôt (Dockerfile, Compose, scripts) est figée par le même digest', () => {
    const fichiers = ['mongo/Dockerfile', ...COMPOSE, 'docker-compose.test.yml', 'docker-compose.e2e.yml', 'scripts/preuves-docker.sh', 'scripts/preuve-mongodb-44.sh', 'scripts/demarrer-dev.sh'];
    for (const f of fichiers) {
      for (const ligne of lire(f).split('\n').filter((l) => /^\s*(FROM|image:)\s+mongo|IMAGE_MONGO=|docker run .*mongo:/.test(l))) {
        expect(ligne, f).toContain(imageMongoFigee());
      }
    }
  });

  it('mongod temporaire des tests : version figée (code, server/package.json, preparer-mongodb.sh), jamais la version par défaut', async () => {
    const { VERSION_MONGO } = await import('../e2e/mongoTemporaire.js');
    expect(VERSION_MONGO).toBe(versionMongoProduction());
    expect(JSON.parse(lire('server/package.json')).config.mongodbMemoryServer.version).toBe(versionMongoProduction());
    expect(lire('scripts/preparer-mongodb.sh')).toContain(`VERSION_MONGO=${versionMongoProduction()}\n`);
    expect(lire('server/e2e/apiE2e.js')).toContain("from './mongoTemporaire.js'");
    expect(lire('server/test/mongo.integration.test.js')).toContain("from '../e2e/mongoTemporaire.js'");
    for (const f of ['server/e2e/apiE2e.js', 'server/test/mongo.integration.test.js']) expect(lire(f), f).not.toMatch(/MongoMemoryServer\.create\(/);
  });
});

// Images Docker sans Docker : les COPY des Dockerfiles sont rejoués dans un dossier temporaire (disposition
// exacte de l'image), puis Node importe réellement chaque module de l'API depuis cette disposition. Une copie
// oubliée (ex. partage/) ou un chemin relatif faux échoue ici, avant la construction réelle (CI, DevPilot).
describe('Images Docker rejouées sans Docker (disposition des fichiers)', () => {
  const ignores = lire('.dockerignore').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const exclu = (chemin) => ignores.some((motif) => {
    const m = motif.replace(/^\*\*\//, '');
    return chemin === m || chemin.startsWith(`${m}/`) || chemin.split('/').includes(m);
  });
  // Instructions COPY (sans --from) de la dernière étape, avec le WORKDIR en vigueur.
  function copiesEtapeFinale(dockerfile) {
    const etapes = lire(dockerfile).split(/^FROM .*$/m);
    let workdir = '/';
    return etapes.at(-1).split('\n').flatMap((ligne) => {
      const w = /^WORKDIR (\S+)$/.exec(ligne);
      if (w) workdir = w[1];
      const c = /^COPY (?!--from)(\S+) (\S+)$/.exec(ligne);
      if (!c) return [];
      let destination = c[2].startsWith('/') ? c[2] : join(workdir, c[2]);
      if (/(^\.|\/)$/.test(c[2])) destination = join(destination, basename(c[1])); // « COPY fichier ./ »
      return [{ source: c[1], destination }];
    });
  }

  it.each(['client/Dockerfile', 'server/Dockerfile', 'mongo/Dockerfile', 'tests/Dockerfile'])('%s : chaque source copiée existe dans le contexte (racine) et n’est pas exclue', (dockerfile) => {
    const sources = [...lire(dockerfile).matchAll(/^COPY (?!--from)(\S+) \S+$/gm)].map((m) => m[1]);
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) {
      expect(existsSync(join(racine, source)), source).toBe(true);
      expect(exclu(source), source).toBe(false);
    }
  });

  it('image api : tous les modules se chargent depuis la disposition de l’image (partage/ compris)', () => {
    const image = mkdtempSync(join(tmpdir(), 'image-api-'));
    try {
      for (const { source, destination } of copiesEtapeFinale('server/Dockerfile')) {
        cpSync(join(racine, source), join(image, destination), { recursive: true });
      }
      // node_modules : étape « deps » (npm ci --omit=dev) → dépendances installées localement
      symlinkSync(join(racine, 'server', 'node_modules'), join(image, 'app/server/node_modules'), 'dir');
      const src = join(image, 'app/server/src');
      // points d'entrée (lancés par node, jamais importés) : vérifiés par --check seulement
      const entrees = ['index.js', 'verifierSante.js', 'migrer.js'];
      const modules = readdirSync(src).filter((f) => f.endsWith('.js') && !entrees.includes(f));
      expect(modules).toEqual(expect.arrayContaining(['app.js', 'limiteur.js', 'progression.js']));
      const code = modules.map((m) => `await import(${JSON.stringify(join(src, m))});`).join('\n');
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', cwd: join(image, 'app/server') });
      expect(r.status, r.stderr).toBe(0);
      for (const point of entrees) {
        expect(spawnSync(process.execPath, ['--check', join(src, point)]).status, point).toBe(0);
      }
      expect(existsSync(join(image, 'app/partage/enfants.js'))).toBe(true);
    } finally {
      rmSync(image, { recursive: true, force: true });
    }
  });
});

// Suite de tests conteneurisée en une commande (docker-compose.test.yml) : mongo → api → front → tests.
describe('docker-compose.test.yml (tests conteneurisés, une seule commande)', () => {
  const contenu = lire('docker-compose.test.yml');
  const { services, volumes } = parse(contenu);

  it('décrit les services mongo, api, front et tests (story #225 : plus de seconde base mongo-compat)', () => {
    expect(Object.keys(services).sort()).toEqual(['api', 'front', 'mongo', 'tests']);
    expect(contenu).not.toMatch(/mongo-compat|MONGODB_URI_TEST_COMPAT|MONGO_COMPAT_OBLIGATOIRE/);
    expect(lire('.env.example')).not.toMatch(/MONGODB_URI_TEST_COMPAT|MONGO_COMPAT_/);
  });

  it('mongo : image mongo:4.4.29 (version de production complète, jamais latest) et healthcheck ping du client mongo', () => {
    expect(services.mongo.image).toBe(imageMongoFigee());
    expect(contenu).not.toMatch(/:latest\b/);
    expect(services.mongo.healthcheck.test).toEqual(['CMD', 'mongo', '--quiet', '--eval', "db.adminCommand('ping')"]);
  });

  it.each([
    ['api', ['CMD', 'node', 'src/verifierSante.js']],
    ['front', ['CMD', 'wget', '-q', '-O', '/dev/null', 'http://127.0.0.1:8080/']],
  ])('%s a un healthcheck', (nom, commande) => {
    expect(services[nom].healthcheck.test).toEqual(commande);
  });

  it.each(['mongo', 'api', 'front'])('healthcheck de %s : délais et essais renseignés', (nom) => {
    const sante = services[nom].healthcheck;
    for (const cle of ['interval', 'timeout', 'start_period']) expect(sante[cle], cle).toMatch(/^\d+s$/);
    expect(sante.retries).toBeGreaterThanOrEqual(5);
  });

  it('ordre de démarrage : chaque service attend que ses dépendances soient saines', () => {
    expect(services.mongo.depends_on).toBeUndefined();
    expect(services.api.depends_on).toEqual({ mongo: { condition: 'service_healthy' } });
    expect(services.front.depends_on).toEqual({ api: { condition: 'service_healthy' } });
    expect(services.tests.depends_on).toEqual({
      mongo: { condition: 'service_healthy' },
      api: { condition: 'service_healthy' },
      front: { condition: 'service_healthy' },
    });
  });

  it('images construites depuis la racine avec les Dockerfiles du dépôt', () => {
    expect(services.api.build).toEqual({ context: '.', dockerfile: 'server/Dockerfile' });
    expect(services.front.build).toMatchObject({ context: '.', dockerfile: 'client/Dockerfile' });
    expect(services.tests.build).toEqual({ context: '.', dockerfile: 'tests/Dockerfile' });
  });

  // Story #261 : recommandation Playwright pour Docker (navigateurs dans l'image de test) : un vrai init en PID 1.
  it('service tests : processus init (init: true) pour les navigateurs Playwright, seul service concerné', () => {
    expect(services.tests.init).toBe(true);
    for (const s of ['mongo', 'api', 'front']) expect(services[s].init, s).toBeUndefined();
  });

  it('URI MongoDB alignées sur le nom du service « mongo » ; API sans authentification exigée (base jetable)', () => {
    expect(services.api.environment.MONGODB_URI).toBe('${MONGODB_URI:-mongodb://mongo:27017/maths-en-jouant}');
    expect(services.api.environment.MONGO_AUTH_OBLIGATOIRE).toBe('0');
    expect(services.tests.environment.MONGODB_URI_TEST).toBe('${MONGODB_URI_TEST:-mongodb://mongo:27017/maths-en-jouant-test}');
    expect(lire('.env.example')).toMatch(/^MONGODB_URI=mongodb:\/\/mongo:27017\//m);
  });

  it('suite Vitest contre MongoDB 4.4.29 : tests d’intégration obligatoires, version de production exigée, services vérifiés', () => {
    const env = services.tests.environment;
    expect(env.MONGO_OBLIGATOIRE).toBe('1');
    expect(env.MONGO_VERSION_OBLIGATOIRE).toBe('1');
    expect(env.URL_API_TEST).toBe('http://api:${PORT:-3000}');
    expect(env.URL_FRONT_TEST).toBe('http://front:8080');
  });

  it('aucun conflit de ports : rien n’est publié, ports d’écoute distincts', () => {
    for (const [nom, s] of Object.entries(services)) expect(s.ports, nom).toBeUndefined();
    expect(services.api.environment.PORT).toBe('${PORT:-3000}');
    expect(services.front.environment.API_PORT).toBe('${PORT:-3000}');
    const ecoutes = { mongo: '27017', api: '3000', front: '8080' }; // valeurs par défaut (.env.example : PORT=3000)
    expect(new Set(Object.values(ecoutes)).size).toBe(3);
    expect(lire('.env.example')).toMatch(/^PORT=3000$/m);
  });

  it('réseau interne seulement (aucun port publié, ni accès à l’hôte) : un MongoDB local sur 27017 ne gêne pas', () => {
    const fichier = parse(contenu);
    expect(fichier.networks).toEqual({ interne: { internal: true } });
    for (const [nom, s] of Object.entries(services)) {
      expect(s.networks, nom).toEqual(['interne']);
      expect(s.ports, nom).toBeUndefined();
    }
    expect(contenu).not.toMatch(/^\s*ports:/m);
  });

  it('coupure d’Internet éprouvée à l’exécution dans le conteneur tests (RESEAU_INTERNE_OBLIGATOIRE=1)', () => {
    expect(services.tests.environment.RESEAU_INTERNE_OBLIGATOIRE).toBe('1');
    const test = lire('server/test/reseauInterne.integration.test.js');
    expect(test).toMatch(/process\.env\.RESEAU_INTERNE_OBLIGATOIRE === '1'/);
    expect(test).toMatch(/toBe\('injoignable'\)/);
  });

  it('nom de projet fixe lmej-test, identique au -p du script (commandes manuelles -f sur le même projet)', () => {
    expect(parse(contenu).name).toBe('lmej-test');
    expect(lire('scripts/tests-conteneurs.sh')).toMatch(/^PROJET=lmej-test$/m);
  });

  it('aucun dossier hôte monté, ni privileged, ni network_mode host, ni volume', () => {
    expect(volumes).toBeUndefined();
    for (const [nom, s] of Object.entries(services)) {
      expect(s.volumes, nom).toBeUndefined();
      expect(s.privileged, nom).toBeUndefined();
      expect(s.network_mode, nom).toBeUndefined();
    }
  });

  it('scripts npm à la racine : une commande par étape, toutes via scripts/tests-conteneurs.sh', () => {
    const paquet = JSON.parse(lire('package.json'));
    expect(paquet.dependencies).toBeUndefined();
    expect(paquet.scripts['test:docker']).toBe('bash scripts/tests-conteneurs.sh');
    for (const etape of ['construire', 'demarrer', 'tester', 'nettoyer']) {
      expect(paquet.scripts[`test:docker:${etape}`]).toBe(`bash scripts/tests-conteneurs.sh ${etape}`);
    }
    expect(contenu).toContain('npm run test:docker');
  });

  it('scripts/tests-conteneurs.sh : listes d’images et de services conformes au fichier', () => {
    const script = lire('scripts/tests-conteneurs.sh');
    const liste = (nom) => new RegExp(`^${nom}=\\(([^)]*)\\)$`, 'm').exec(script)[1].split(' ');
    expect(script).toContain('FICHIER=docker-compose.test.yml');
    const telechargees = Object.keys(services).filter((n) => services[n].image && !services[n].build);
    const construites = Object.keys(services).filter((n) => services[n].build);
    expect(liste('IMAGES_TELECHARGEES')).toEqual(telechargees);
    expect(liste('IMAGES_CONSTRUITES')).toEqual(construites);
    // Tous les services attendus par « tests » sont démarrés et attendus avant lui.
    expect(liste('SERVICES_DEMARRES')).toEqual(Object.keys(services.tests.depends_on));
  });

  it('job CI « tests » : une seule étape, exactement ./scripts/tests-conteneurs.sh (script du poste local)', () => {
    const ci = parse(lire('.github/workflows/ci.yml'));
    const job = ci.jobs.tests;
    expect(job.strategy).toBeUndefined();
    expect(job.env).toBeUndefined();
    expect(job.services).toBeUndefined();
    expect(job.steps.filter((e) => e.run).map((e) => [e.run, e.if, e.env])).toEqual([['./scripts/tests-conteneurs.sh', undefined, undefined]]);
    // Aucune autre configuration ni secret dans les jobs de tests
    expect(JSON.stringify(job)).not.toMatch(/secrets\./);
    expect(JSON.stringify(ci.jobs.e2e)).not.toMatch(/secrets\./);
  });

  it('grep dans .github/workflows/ : la ligne du script unique, et aucune autre commande de test Vitest', () => {
    const dossier = join(racine, '.github/workflows');
    const lignes = readdirSync(dossier).filter((f) => /\.ya?ml$/.test(f))
      .flatMap((f) => readFileSync(join(dossier, f), 'utf8').split('\n').map((l) => [f, l]));
    expect(lignes.filter(([, l]) => l.trim() === 'run: ./scripts/tests-conteneurs.sh').length).toBe(1);
    const commandes = lignes.filter(([, l]) => !l.trim().startsWith('#'));
    const vitest = /vitest|npm (run )?test(?!:e2e)\b|npm run test:docker|lancer-tests\.sh/;
    expect(commandes.filter(([, l]) => vitest.test(l))).toEqual([]);
    // Playwright dans un job séparé
    const ci = parse(lire('.github/workflows/ci.yml'));
    const jobsE2e = Object.entries(ci.jobs).filter(([, j]) => JSON.stringify(j).includes('test:e2e')).map(([n]) => n);
    expect(jobsE2e).toEqual(['e2e']);
  });
});

describe('Image des tests (tests/Dockerfile)', () => {
  const dockerfile = lire('tests/Dockerfile');
  const lanceur = lire('tests/lancer-tests.sh');

  it('image Node fixée (version complète), Debian (bash et git requis par les tests des scripts)', () => {
    expect(dockerfile).toMatch(/^FROM node:22\.\d+\.\d+-bookworm-slim AS dependances$/m);
    expect(dockerfile).toMatch(/apt-get install -y --no-install-recommends git/);
  });

  it('dépendances installées par npm ci d’après les package-lock.json, puis copie du dépôt', () => {
    for (const module of ['server', 'client']) {
      expect(dockerfile).toContain(`COPY ${module}/package.json ${module}/package-lock.json ${module}/`);
    }
    expect(dockerfile.match(/npm ci --no-audit/g).length).toBe(2);
    expect(dockerfile).toMatch(/^COPY \. \.$/m);
    expect(dockerfile).toMatch(/^CMD \["bash", "tests\/lancer-tests\.sh"\]$/m);
  });

  it('le lanceur exécute toujours les deux suites et sort en échec si l’une échoue', () => {
    expect(lanceur).toContain('for module in server client; do');
    expect(lanceur).toContain('suite "$module (Vitest)" vitest "$module"');
    expect(lanceur).toContain('vitest() { (cd "$1" && npm test); }');
    expect(lanceur).toMatch(/exit "\$code"\s*$/);
  });

  it('contexte : docs/ et .env.example inclus (relus par les tests), .env et .git exclus', () => {
    const regles = lire('.dockerignore').split('\n').map((l) => l.trim());
    expect(regles).not.toContain('docs');
    expect(regles).toContain('!.env.example');
    expect(regles.indexOf('!.env.example')).toBeGreaterThan(regles.lastIndexOf('**/.env.*'));
    for (const r of ['.git', '.env', '**/node_modules', '**/dist']) expect(regles).toContain(r);
  });

  it('images api et front : base Node fixée (version complète) et npm ci', () => {
    for (const f of ['client/Dockerfile', 'server/Dockerfile']) {
      const contenuDockerfile = lire(f);
      for (const m of contenuDockerfile.matchAll(/^FROM (node:\S+)/gm)) expect(m[1], f).toMatch(/^node:22\.\d+\.\d+-alpine3\.\d+$/);
      expect(contenuDockerfile, f).toMatch(/RUN npm ci/);
    }
  });
});

// Story #222 : Compose applicatif résilient (redémarrage automatique) et cloisonné (base jamais publiée, projet et
// volumes distincts de ceux des tests).
describe('docker-compose.yml : application résiliente et cloisonnée (story #222)', () => {
  const contenu = lire('docker-compose.yml');
  const app = parse(contenu);
  const PROJET_APP = 'maths-en-jouant-app';
  // Projets Compose des tests et vérifications (fichiers « name: » ou « -p » fixes des scripts).
  const projetsTests = () => ({
    'docker-compose.test.yml': parse(lire('docker-compose.test.yml')).name,
    'scripts/tests-conteneurs.sh': /^PROJET=(\S+)$/m.exec(lire('scripts/tests-conteneurs.sh'))?.[1],
    'scripts/mongo-e2e.sh': /lmej-e2e/.exec(lire('scripts/mongo-e2e.sh'))?.[0],
    'scripts/verifier-clone-docker.sh': /maths-clone/.exec(lire('scripts/verifier-clone-docker.sh'))?.[0],
    'scripts/verifier-compose-devpilot.sh': /les-maths-en-jouant/.exec(lire('scripts/verifier-compose-devpilot.sh'))?.[0],
  });

  it('api, web (nginx) et mongo redémarrent d’eux-mêmes : restart: unless-stopped', () => {
    expect(Object.keys(app.services).sort()).toEqual(['api', 'mongo', 'web']);
    for (const [nom, s] of Object.entries(app.services)) expect(s.restart, nom).toBe('unless-stopped');
  });

  // Le shell moderne (absent de l'image 4.4.29) est refusé dans tout le dépôt, CI comprise, par referencesMongo.test.js.
  it('healthcheck de mongo par le shell « mongo » de MongoDB 4.4, identique à celui du mongo de la CI', () => {
    const attendu = ['CMD', 'mongo', '--quiet', '--eval', "db.adminCommand('ping')"];
    expect(app.services.mongo.healthcheck.test).toEqual(attendu);
    expect(parse(lire('docker-compose.test.yml')).services.mongo.healthcheck.test).toEqual(attendu); // service mongo de la CI
  });

  it('mongo n’a aucune section ports ni expose vers l’hôte, aucun réseau hôte ; 27017 n’apparaît dans aucun port publié', () => {
    const { mongo } = app.services;
    expect(mongo.ports).toBeUndefined();
    expect(mongo.network_mode).toBeUndefined();
    for (const [nom, s] of Object.entries(app.services)) {
      for (const p of s.ports ?? []) expect(interpoler(String(p)), nom).not.toMatch(/27017/);
    }
    for (const f of ['docker-compose.override.yml', 'compose.override.yml']) expect(existsSync(join(racine, f)), f).toBe(false);
  });

  it('nom de projet fixe, distinct de tous les projets de test et de DevPilot', () => {
    expect(app.name).toBe(PROJET_APP);
    const tests = projetsTests();
    for (const [source, projet] of Object.entries(tests)) {
      expect(projet, source).toBeTruthy();
      expect(projet, source).not.toBe(PROJET_APP);
    }
    expect(parse(lire('docker-compose.devpilot.yml')).name).toBeUndefined(); // projet fixé par -p les-maths-en-jouant
  });

  it('volumes de l’application (préfixés par le projet) distincts de ceux des tests ; aucun nom de volume figé partagé', () => {
    const volumesApp = Object.entries(app.volumes).map(([cle, v]) => v?.name ?? `${PROJET_APP}_${cle}`);
    expect(volumesApp.sort()).toEqual([`${PROJET_APP}_donnees-mongo`, `${PROJET_APP}_secrets-mongo`]);
    expect(parse(lire('docker-compose.test.yml')).volumes).toBeUndefined();
    expect(parse(lire('docker-compose.e2e.yml')).volumes).toBeUndefined();
    for (const projet of Object.values(projetsTests())) {
      for (const v of volumesApp) expect(v.startsWith(`${projet}_`), `${projet} / ${v}`).toBe(false);
    }
  });

  it('lancer les tests ne vise jamais le projet de l’application, et l’application ne vise jamais un projet de test', () => {
    const scriptsTests = ['scripts/tests-conteneurs.sh', 'scripts/mongo-e2e.sh', 'scripts/verifier-clone-docker.sh', 'scripts/verifier-compose-devpilot.sh',
      'scripts/forcer-echecs-conteneurs.sh', 'scripts/preuves-docker.sh', 'scripts/preuve-mongodb-44.sh', 'scripts/verifier-readme-tests-docker.sh', '.github/workflows/ci.yml'];
    for (const f of scriptsTests) expect(lire(f), f).not.toContain(PROJET_APP);
    for (const f of ['demarrer-app.sh', 'scripts/demarrer-dev.sh']) {
      const script = lire(f);
      for (const projet of Object.values(projetsTests())) expect(script, `${f} / ${projet}`).not.toMatch(new RegExp(`-p ${projet}\\b`));
      expect(script, f).not.toMatch(/down -v/);
    }
  });
});
