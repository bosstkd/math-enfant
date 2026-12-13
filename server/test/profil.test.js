// Identifiant du profil dérivé de la clé (partage/profil.js), commun au client et au serveur.
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PREFIXE_PROFIL, profilDepuisCle, sha256Hex } from '../../partage/profil.js';
import { profilValide } from '../src/progression.js';

const sha256Node = (t) => createHash('sha256').update(t).digest('hex');

describe('partage/profil.js', () => {
  it('SHA-256 identique à node:crypto (tailles limites de blocs, UTF-8)', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 200]) expect(sha256Hex('x'.repeat(n)), String(n)).toBe(sha256Node('x'.repeat(n)));
    expect(sha256Hex('é🙂ü')).toBe(sha256Node('é🙂ü'));
    for (let i = 0; i < 20; i++) {
      const t = randomBytes(32).toString('hex');
      expect(sha256Hex(t)).toBe(sha256Node(t));
    }
  });

  it('profil = UUID v4 valide, stable pour une clé, distinct d’une clé à l’autre, sans trace de la clé', () => {
    const cle = randomBytes(32).toString('hex');
    const profil = profilDepuisCle(cle);
    expect(profilValide(profil)).toBe(true);
    expect(profilDepuisCle(cle)).toBe(profil);
    expect(profil.replace(/-/g, '').slice(0, 12)).toBe(sha256Node(PREFIXE_PROFIL + cle).slice(0, 12));
    expect(cle).not.toContain(profil.replace(/-/g, '').slice(0, 8));
    const autres = new Set(Array.from({ length: 200 }, () => profilDepuisCle(randomBytes(32).toString('hex'))));
    expect(autres.size).toBe(200);
    for (const p of autres) expect(profilValide(p)).toBe(true);
  });

  it('utilisé par le serveur (réservation) et par le client (création du profil), sans copie', () => {
    expect(readFileSync(new URL('../src/app.js', import.meta.url), 'utf8')).toContain("from '../../partage/profil.js'");
    expect(readFileSync(new URL('../../client/src/services/progression.js', import.meta.url), 'utf8')).toContain(
      "from '../../../partage/profil.js'",
    );
  });
});
