// Déploiement Docker Compose : port de l'API paramétrable de bout en bout et identifiants MongoDB partagés.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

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
    expect(dockerfile).toMatch(/COPY nginx\.conf \/etc\/nginx\/templates\/default\.conf\.template/);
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
