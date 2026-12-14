// @vitest-environment node
// Tests navigateur contre l'API réelle : relais <préfixe>api de Vite, et au moins un fichier e2e sans interception.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { relaisApi } from '../vite.config.js';

const DOSSIER_E2E = join(import.meta.dirname, '..', 'e2e');

describe('API réelle des tests navigateur', () => {
  it('relais <préfixe>api → API, préfixe retiré (comme nginx)', () => {
    const relais = relaisApi('/test/les-maths-en-jouant/', 4180);
    const regle = relais['/test/les-maths-en-jouant/api'];
    expect(regle.target).toBe('http://127.0.0.1:4180');
    expect(regle.rewrite('/test/les-maths-en-jouant/api/profils/x/album')).toBe('/api/profils/x/album');
    const racine = relaisApi('/', 3000)['/api'];
    expect(racine.rewrite('/api/sante')).toBe('/api/sante');
  });

  it('apiReelle.e2e.js appelle l’API sans jamais l’intercepter (ni page.route ni simulerApi)', () => {
    const code = readFileSync(join(DOSSIER_E2E, 'apiReelle.e2e.js'), 'utf8');
    expect(code).not.toMatch(/\.route\(|simulerApi|routeFromHAR/);
    expect(code).toMatch(/api\/profils\/\$\{profil\}\/progression/);
    expect(code).toMatch(/api\/profils\/\$\{profil\}\/reglages/);
    expect(code).toMatch(/api\/profils\/\$\{profil\}\/album/);
  });

  it('les autres fichiers e2e qui touchent l’API l’interceptent (aucun appel réel caché)', () => {
    for (const f of readdirSync(DOSSIER_E2E).filter((n) => n.endsWith('.e2e.js') && n !== 'apiReelle.e2e.js')) {
      const code = readFileSync(join(DOSSIER_E2E, f), 'utf8');
      const tests = code.split(/\n(?=\s*test\()/).filter((b) => /^\s*test\(/.test(b)).length;
      expect(tests, f).toBeGreaterThan(0);
      expect(code, f).toMatch(/simulerApi|page\.route\(/);
    }
  });
});
