// Authentification MongoDB : l'API construit sa chaîne de connexion à partir des mêmes variables que « mongo ».
import { describe, expect, it } from 'vitest';
import { avecAuthentification, configurationMongo, uriMongo } from '../src/configuration.js';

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
    expect(configurationMongo({ MONGODB_URI: BASE })).toEqual({ uri: BASE, authentification: false, partiel: false });
    const active = configurationMongo({ MONGODB_URI: BASE, MONGO_INITDB_ROOT_USERNAME: 'a', MONGO_INITDB_ROOT_PASSWORD: 'b' });
    expect(active.authentification).toBe(true);
    expect(avecAuthentification(active.uri)).toBe(true);
  });

  it('signale des identifiants partiels', () => {
    expect(configurationMongo({ MONGODB_URI: BASE, MONGO_INITDB_ROOT_USERNAME: 'a' }).partiel).toBe(true);
  });
});
