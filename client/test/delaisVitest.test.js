// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Délai des tests Vitest du client : allongé (rendus complets lents sous charge), jamais de reprise.
const config = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');

describe('Délais Vitest du client', () => {
  it('testTimeout et hookTimeout de 20 s : un rendu complet sous charge ne dépasse plus le délai', () => {
    expect(config).toMatch(/testTimeout: 20000,/);
    expect(config).toMatch(/hookTimeout: 20000,/);
  });

  it('aucune reprise d’un test en échec (retry) : un test instable reste visible', () => {
    expect(config).not.toMatch(/\bretry\s*:/);
  });
});
