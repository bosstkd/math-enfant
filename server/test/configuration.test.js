// Authentification MongoDB : l'API construit sa chaîne de connexion à partir des mêmes variables que « mongo ».
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { avecAuthentification, configurationMongo, motDePasseMongo, uriMongo } from '../src/configuration.js';

const BASE = 'mongodb://mongo:27017/maths-en-jouant';
// URI attendue avec identifiants (assemblée pour ne pas ressembler à un secret en dur).
const avec = (schema, ids, reste) => `${schema}://${ids.join(':')}@${reste}`;

describe('uriMongo', () => {
  it('sans identifiants : URI inchangée (authentification désactivée)', () => {
    expect(uriMongo(BASE, '', '')).toBe(BASE);
    expect(uriMongo(BASE, undefined, undefined)).toBe(BASE);
  });

  it('identifiants incomplets : URI inchangée', () => {
    expect(uriMongo(BASE, 'admin', '')).toBe(BASE);
    expect(uriMongo(BASE, '', 'x')).toBe(BASE);
  });

  it('ajoute les identifiants encodés et authSource=admin', () => {
    const uri = uriMongo(BASE, 'admin', 'p@ss:/w?d');
    expect(uri).toBe(avec('mongodb', ['admin', encodeURIComponent('p@ss:/w?d')], 'mongo:27017/maths-en-jouant?authSource=admin'));
    expect(new URL(uri).password).toBe(encodeURIComponent('p@ss:/w?d'));
  });

  it('complète des options existantes et respecte un authSource fourni', () => {
    expect(uriMongo(`${BASE}?retryWrites=true`, 'a', 'b')).toBe(avec('mongodb', ['a', 'b'], 'mongo:27017/maths-en-jouant?retryWrites=true&authSource=admin'));
    expect(uriMongo(`${BASE}?authSource=autre`, 'a', 'b')).toBe(avec('mongodb', ['a', 'b'], 'mongo:27017/maths-en-jouant?authSource=autre'));
    expect(uriMongo('mongodb://mongo:27017', 'a', 'b')).toBe(avec('mongodb', ['a', 'b'], 'mongo:27017/?authSource=admin'));
    expect(uriMongo('mongodb+srv://grappe.exemple/base', 'a', 'b')).toBe(avec('mongodb+srv', ['a', 'b'], 'grappe.exemple/base?authSource=admin'));
  });

  it('ne touche pas une URI qui contient déjà des identifiants', () => {
    const existante = avec('mongodb', ['u', 'v'], 'mongo:27017/base');
    expect(uriMongo(existante, 'a', 'b')).toBe(existante);
  });

  it('URI vide : pas de base', () => {
    expect(uriMongo('', 'a', 'b')).toBe('');
    expect(uriMongo(undefined, 'a', 'b')).toBeUndefined();
  });
});

describe('configurationMongo', () => {
  it('signale l’authentification active ou désactivée', () => {
    expect(configurationMongo({ MONGODB_URI: BASE })).toEqual({ uri: BASE, authentification: false, partiel: false, refus: false });
    const active = configurationMongo({ MONGODB_URI: BASE, MONGO_INITDB_ROOT_USERNAME: 'a', MONGO_INITDB_ROOT_PASSWORD: 'b' });
    expect(active.authentification).toBe(true);
    expect(avecAuthentification(active.uri)).toBe(true);
  });

  it('signale des identifiants partiels', () => {
    expect(configurationMongo({ MONGODB_URI: BASE, MONGO_INITDB_ROOT_USERNAME: 'a' }).partiel).toBe(true);
  });
});

describe('Authentification MongoDB : active par défaut sous Compose, exigée par MONGO_AUTH_OBLIGATOIRE', () => {
  const identifiants = { MONGO_INITDB_ROOT_USERNAME: 'a', MONGO_INITDB_ROOT_PASSWORD: 'b' };

  it('MONGO_AUTH_OBLIGATOIRE=1 : refus sans identifiants, accepté avec ; sans effet par défaut ou sans base', () => {
    expect(configurationMongo({ MONGODB_URI: BASE, MONGO_AUTH_OBLIGATOIRE: '1' }).refus).toBe(true);
    expect(configurationMongo({ MONGODB_URI: BASE, MONGO_AUTH_OBLIGATOIRE: '1', ...identifiants }).refus).toBe(false);
    expect(configurationMongo({ MONGODB_URI: BASE, MONGO_AUTH_OBLIGATOIRE: '1', MONGO_INITDB_ROOT_USERNAME: 'a' }).refus).toBe(true);
    expect(configurationMongo({ MONGODB_URI: BASE, MONGO_AUTH_OBLIGATOIRE: '0' }).refus).toBe(false);
    expect(configurationMongo({ MONGODB_URI: '', MONGO_AUTH_OBLIGATOIRE: '1' }).refus).toBe(false);
  });

  it('l’API refuse réellement de démarrer (code 1, message explicite) avec une base sans authentification', () => {
    const r = spawnSync(process.execPath, ['src/index.js'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { PATH: process.env.PATH, MONGODB_URI: BASE, MONGO_AUTH_OBLIGATOIRE: '1', PORT: '0', SESSION_SECRET: 'valeur-fictive-'.padEnd(40, 'x') },
      encoding: 'utf8',
      timeout: 10000,
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('MONGO_AUTH_OBLIGATOIRE=1');
    expect(r.stderr).toContain('MONGO_INITDB_ROOT_PASSWORD_FILE');
  });

  it('mot de passe lu dans MONGO_INITDB_ROOT_PASSWORD_FILE (Compose : généré dans secrets-mongo)', () => {
    const fichiers = { '/secrets/mongo-motdepasse': 'genere123\n' };
    const lireFichier = (c) => {
      if (!(c in fichiers)) throw new Error('ENOENT');
      return fichiers[c];
    };
    const env = { MONGODB_URI: BASE, MONGO_INITDB_ROOT_USERNAME: 'maths-en-jouant', MONGO_AUTH_OBLIGATOIRE: '1' };
    const avecFichier = configurationMongo({ ...env, MONGO_INITDB_ROOT_PASSWORD_FILE: '/secrets/mongo-motdepasse' }, lireFichier);
    expect(avecFichier).toMatchObject({ authentification: true, refus: false, partiel: false });
    expect(avecFichier.uri).toBe(uriMongo(BASE, 'maths-en-jouant', 'genere123'));
    // la variable directe prime sur le fichier
    expect(motDePasseMongo({ MONGO_INITDB_ROOT_PASSWORD: 'direct', MONGO_INITDB_ROOT_PASSWORD_FILE: '/secrets/mongo-motdepasse' }, lireFichier)).toBe('direct');
    // fichier absent : pas d'authentification → refus en production
    const absent = configurationMongo({ ...env, MONGO_INITDB_ROOT_PASSWORD_FILE: '/secrets/absent' }, lireFichier);
    expect(absent).toMatchObject({ authentification: false, refus: true, partiel: true });
  });

  it('Compose active l’authentification par défaut : MONGO_AUTH_OBLIGATOIRE (défaut 1) transmis au service api', () => {
    for (const fichier of ['docker-compose.yml', 'docker-compose.devpilot.yml']) {
      const contenu = readFileSync(new URL(`../../${fichier}`, import.meta.url), 'utf8');
      const api = contenu.split(/^  (?=\w+:$)/m).find((b) => b.startsWith('api:'));
      expect(api, fichier).toMatch(/^\s+MONGO_AUTH_OBLIGATOIRE: \$\{MONGO_AUTH_OBLIGATOIRE:-1\}$/m);
    }
  });
});
