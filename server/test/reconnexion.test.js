// Reconnexion MongoDB sans limite : l'API finit toujours par devenir prête quand la base revient.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DELAI_MAX_MS, connecterSansLimite, delaiReessai } from '../src/reconnexion.js';

const ici = dirname(fileURLToPath(import.meta.url));

function scenario(echecs) {
  let appels = 0;
  const attentes = [];
  const messages = [];
  const resultat = connecterSansLimite({
    tenter: async () => {
      appels++;
      if (appels <= echecs) throw new Error('connexion refusée');
    },
    attendre: async (ms) => attentes.push(ms),
    journal: { warn: (m) => messages.push(m) },
  });
  return { resultat, attentes, messages, appels: () => appels };
}

describe('reconnexion MongoDB', () => {
  it('attente croissante 1 s, 2 s, 4 s… plafonnée à 30 s', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((e) => delaiReessai(e))).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    expect(delaiReessai(1000)).toBe(DELAI_MAX_MS);
  });

  it('continue au-delà de 10 échecs et se connecte dès que la base répond', async () => {
    const s = scenario(25);
    await expect(s.resultat).resolves.toBe(true);
    expect(s.appels()).toBe(26);
    expect(s.attentes).toHaveLength(25);
    expect(Math.max(...s.attentes)).toBe(DELAI_MAX_MS);
    expect(s.messages[24]).toMatch(/essai 25, nouvel essai dans 30 s/);
  });

  it('base disponible : connexion immédiate, sans attente', async () => {
    const s = scenario(0);
    await expect(s.resultat).resolves.toBe(true);
    expect(s.attentes).toEqual([]);
  });

  it('peut être arrêtée (arrêt du serveur)', async () => {
    let n = 0;
    const r = await connecterSansLimite({
      tenter: async () => { throw new Error('absente'); },
      attendre: async () => {},
      journal: { warn() {} },
      arrete: () => ++n > 3,
    });
    expect(r).toBe(false);
  });

  it('le démarrage de l’API l’utilise (plus de limite à 10 essais)', () => {
    const index = readFileSync(join(ici, '..', 'src', 'index.js'), 'utf8');
    expect(index).toContain('connecterSansLimite(');
    expect(index).not.toMatch(/essais\s*=\s*\d+/);
  });
});
