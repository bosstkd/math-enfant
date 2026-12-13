// Déploiement Docker Compose : port de l'API paramétrable de bout en bout et identifiants MongoDB partagés.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { majeureImage, majeureMongoProduction } from './versionMongo.js';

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
    expect(modele).toMatch(/proxy_pass http:\/\/\$\{API_HOTE\}:\$\{API_PORT\};/);
  });

  it('le Dockerfile installe le modèle et fixe les défauts api:3000 et le filtre API_', () => {
    const dockerfile = lire('client/Dockerfile');
    expect(dockerfile).toMatch(/COPY client\/nginx\.conf \/etc\/nginx\/templates\/default\.conf\.template/);
    expect(dockerfile).not.toMatch(/conf\.d\/default\.conf\s*$/m);
    expect(ENV_DOCKERFILE).toEqual({ API_HOTE: 'api', API_PORT: '3000', NGINX_ENVSUBST_FILTER: '^API_' });
  });

  it('substitution : port choisi relayé, variables nginx ($host…) intactes', () => {
    const filtre = new RegExp(ENV_DOCKERFILE.NGINX_ENVSUBST_FILTER);
    const env = { ...ENV_DOCKERFILE, API_PORT: '4000', host: 'piège' };
    const conf = envsubstNginx(modele, env, filtre);
    expect(conf).toContain('proxy_pass http://api:4000;');
    expect(conf).toContain('proxy_set_header Host $host;');
    expect(conf).toContain('$proxy_add_x_forwarded_for');
    expect(envsubstNginx(modele, ENV_DOCKERFILE, filtre)).toContain('proxy_pass http://api:3000;');
  });
});

describe.each(COMPOSE)('%s', (fichier) => {
  const contenu = lire(fichier);

  it('PORT est transmis à la fois à l’API et au relais nginx', () => {
    expect(service(contenu, 'api')).toMatch(/^\s+PORT: \$\{PORT:-3000\}$/m);
    expect(service(contenu, 'web')).toMatch(/^\s+API_PORT: \$\{PORT:-3000\}$/m);
    expect(contenu).not.toMatch(/PORT: "3000"/);
  });

  it('les identifiants MongoDB sont partagés par « mongo » et « api »', () => {
    for (const nom of ['mongo', 'api']) {
      const bloc = service(contenu, nom);
      expect(bloc, nom).toMatch(/^\s+MONGO_INITDB_ROOT_USERNAME: \$\{MONGO_INITDB_ROOT_USERNAME:-\}$/m);
      expect(bloc, nom).toMatch(/^\s+MONGO_INITDB_ROOT_PASSWORD: \$\{MONGO_INITDB_ROOT_PASSWORD:-\}$/m);
    }
  });

  it('MongoDB n’est pas publié hors du réseau Compose', () => {
    expect(service(contenu, 'mongo')).not.toMatch(/ports:/);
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

  it('le YAML décrit web, api et mongo, avec un volume nommé pour les données', () => {
    expect(Object.keys(services).sort()).toEqual(['api', 'mongo', 'web']);
    expect(services.mongo.volumes).toEqual(['donnees-mongo:/data/db']);
    expect(volumes).toHaveProperty('donnees-mongo');
  });

  it.each([
    ['mongo', ['CMD', 'mongosh', '--quiet', '--eval', "db.adminCommand('ping').ok"]],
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

// Une seule version majeure de MongoDB : production (Compose), CI et mongod temporaire des tests locaux.
// Seule exception : processeur sans AVX (MongoDB ≥ 5 impossible) → 4.4, signalée par le test d'intégration.
describe('Version de MongoDB alignée sur la production', () => {
  it('source unique : image mongo:<majeure> de docker-compose.devpilot.yml (8)', () => {
    expect(majeureMongoProduction()).toBe(8);
    expect(majeureImage('mongo:8.0.4')).toBe(8);
    expect(majeureImage('mongo:latest')).toBeNull();
  });

  it('docker-compose.yml et le service de la CI utilisent la même majeure', () => {
    expect(majeureImage(parse(lire('docker-compose.yml')).services.mongo.image)).toBe(majeureMongoProduction());
    const ci = parse(lire('.github/workflows/ci.yml'));
    const services = Object.values(ci.jobs).flatMap((j) => Object.values(j.services ?? {}));
    expect(services.length).toBeGreaterThan(0);
    for (const s of services) expect(majeureImage(s.image)).toBe(majeureMongoProduction());
    expect(lire('.github/workflows/ci.yml')).toMatch(/MONGO_VERSION_OBLIGATOIRE: \$\{\{ matrix\.module == 'server' && '1'/);
  });

  it('tests locaux (processeur avec AVX) : mongod temporaire par défaut de la même majeure', async () => {
    const { DEFAULT_VERSION } = await import('mongodb-memory-server-core/lib/util/resolveConfig.js');
    expect(Number(DEFAULT_VERSION.split('.')[0])).toBe(majeureMongoProduction());
    // preparer-mongodb.sh ne fixe une autre version que sans AVX
    expect(lire('scripts/preparer-mongodb.sh')).toMatch(/grep -qw avx "\$cpuinfo".*exit 0/);
  });
});
