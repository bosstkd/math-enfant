// Garde-fou de la dette « MongoDB 4.4 en fin de vie » (story #225) : refus de démarrer en production sur une branche
// du serveur en fin de vie, avertissement ailleurs. L'exécution contre la vraie base 4.4.29 est dans
// mongo.integration.test.js.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAJEURE_MIN_MAINTENUE, controleVersionServeur, majeure } from '../src/versionServeur.js';
import { versionMongoProduction } from './versionMongo.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('controleVersionServeur', () => {
  it('lit la branche majeure', () => {
    expect(majeure('4.4.29')).toBe(4);
    expect(majeure('8.0.4')).toBe(8);
    expect(majeure('x')).toBeNull();
    expect(majeure(undefined)).toBeNull();
  });

  it('version du dépôt (4.4.29) : avertissement hors production, refus avec MISE_EN_PRODUCTION=1', () => {
    const v = versionMongoProduction();
    const dev = controleVersionServeur(v, {});
    expect(dev.niveau).toBe('avertissement');
    expect(dev.message).toContain(`${v} en fin de vie`);
    expect(controleVersionServeur(v, { MISE_EN_PRODUCTION: '0' }).niveau).toBe('avertissement');
    const prod = controleVersionServeur(v, { MISE_EN_PRODUCTION: '1' });
    expect(prod.niveau).toBe('refus');
    expect(prod.message).toMatch(/^MISE_EN_PRODUCTION=1 : .*Monter de version avant toute mise en production/);
  });

  it('branche maintenue : aucun message, même en production', () => {
    expect(controleVersionServeur(`${MAJEURE_MIN_MAINTENUE}.0.1`, { MISE_EN_PRODUCTION: '1' })).toEqual({ niveau: 'ok' });
    expect(controleVersionServeur(`${MAJEURE_MIN_MAINTENUE + 1}.2.0`, {})).toEqual({ niveau: 'ok' });
    expect(controleVersionServeur(`${MAJEURE_MIN_MAINTENUE - 1}.0.9`, { MISE_EN_PRODUCTION: '1' }).niveau).toBe('refus');
  });

  it('version illisible : refusée en production (prudence)', () => {
    expect(controleVersionServeur(undefined, { MISE_EN_PRODUCTION: '1' }).niveau).toBe('refus');
    expect(controleVersionServeur('', {}).message).toContain('illisible');
  });

  it('appliqué par index.js après chaque connexion, avant l’initialisation du dépôt ; arrêt (code 1) en cas de refus', () => {
    const index = readFileSync(join(racine, 'server/src/index.js'), 'utf8');
    expect(index).toContain("import { controleVersionServeur } from './versionServeur.js';");
    const iControle = index.indexOf('controleVersionServeur(version, { MISE_EN_PRODUCTION: process.env.MISE_EN_PRODUCTION })');
    expect(iControle).toBeGreaterThan(index.indexOf('await connecter(mongoUri)'));
    expect(iControle).toBeLessThan(index.indexOf('creerDepotMongo(db)'));
    expect(index.slice(iControle)).toMatch(/niveau === 'refus'\) \{\s*console\.error\(controle\.message\);\s*process\.exit\(1\);/);
  });

  it('jamais activé par les fichiers Compose du dépôt (outil de test, pas de production)', () => {
    for (const f of ['docker-compose.yml', 'docker-compose.devpilot.yml', 'docker-compose.test.yml']) {
      expect(readFileSync(join(racine, f), 'utf8'), f).not.toContain('MISE_EN_PRODUCTION');
    }
    expect(readFileSync(join(racine, '.env.example'), 'utf8')).toMatch(/^MISE_EN_PRODUCTION=$/m);
  });
});
