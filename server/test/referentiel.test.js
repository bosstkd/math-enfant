// Référentiel commun client/serveur (partage/referentiel.js) : une seule déclaration des listes d'identifiants.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AUTOCOLLANTS as AUTOCOLLANTS_CLIENT, IDS_AUTOCOLLANTS as IDS_CLIENT } from '../../client/src/data/autocollants.js';
import { NOTIONS as NOTIONS_CLIENT, OPERATIONS as OPERATIONS_CLIENT } from '../../client/src/data/operations.js';
import { ID_DIZAINES, IDS_AUTOCOLLANTS, IDS_NOTIONS, IDS_OPERATIONS } from '../../partage/referentiel.js';
import { AUTOCOLLANTS } from '../src/album.js';
import { NOTIONS, OPERATIONS } from '../src/progression.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sources = (dossier) =>
  readdirSync(join(racine, dossier), { recursive: true })
    .filter((f) => /\.(js|jsx)$/.test(f))
    .map((f) => [join(dossier, f), readFileSync(join(racine, dossier, f), 'utf8')]);

describe('Référentiel commun', () => {
  it('contenu : 4 opérations, notions = opérations + dizaines, 24 autocollants distincts', () => {
    expect(IDS_OPERATIONS).toEqual(['addition', 'soustraction', 'multiplication', 'division']);
    expect(IDS_NOTIONS).toEqual([...IDS_OPERATIONS, ID_DIZAINES]);
    expect(new Set(IDS_AUTOCOLLANTS).size).toBe(24);
    expect(Object.isFrozen(IDS_NOTIONS) && Object.isFrozen(IDS_AUTOCOLLANTS)).toBe(true);
  });

  it('le serveur et le client utilisent les mêmes listes (mêmes objets côté serveur)', () => {
    expect(OPERATIONS).toBe(IDS_OPERATIONS);
    expect(NOTIONS).toBe(IDS_NOTIONS);
    expect(AUTOCOLLANTS).toBe(IDS_AUTOCOLLANTS);
    expect(IDS_CLIENT).toBe(IDS_AUTOCOLLANTS);
    expect(OPERATIONS_CLIENT.map((o) => o.id)).toEqual(IDS_OPERATIONS);
    expect(NOTIONS_CLIENT.map((n) => n.id)).toEqual(IDS_NOTIONS);
    expect(AUTOCOLLANTS_CLIENT.map((a) => a.id)).toEqual(IDS_AUTOCOLLANTS);
  });

  it('aucune liste recopiée dans le code du client ou du serveur', () => {
    // Indices d'une copie : la suite littérale des identifiants (opérations ou autocollants).
    const copieOperations = /['"]addition['"]\s*,\s*['"]soustraction['"]\s*,\s*['"]multiplication['"]/;
    const copieAutocollants = /['"]soleil['"]\s*,\s*['"]arc-en-ciel['"]/;
    const copieNotions = /\.\.\.\s*OPERATIONS\s*,\s*['"]dizaines['"]/;
    for (const [fichier, texte] of [...sources('server/src'), ...sources('client/src')]) {
      expect(texte, fichier).not.toMatch(copieOperations);
      expect(texte, fichier).not.toMatch(copieAutocollants);
      expect(texte, fichier).not.toMatch(copieNotions);
    }
  });
});
