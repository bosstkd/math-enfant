// Opérateurs MongoDB admis : le code serveur ne doit employer que des opérateurs exécutés pour de vrai sur MongoDB
// 4.4.29 (seule version du dépôt) : tout nouvel opérateur fait échouer ce test tant qu'il n'a pas reçu un exemple
// exécutable dans test/operateursMongo.js (EXEMPLES_OPERATEURS), exécuté sur une vraie base par
// test/mongo.integration.test.js (image des tests : mongo et mongo-compat de docker-compose.test.yml).
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXEMPLES_OPERATEURS, OPERATEURS_ADMIS } from './operateursMongo.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');


// Opérateurs employés : clés d'objet `$xxx:` (les chemins de champ '$niveau' et variables '$$x' sont des valeurs).
export function operateursEmployes(code) {
  const sansCommentaires = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return [...sansCommentaires.matchAll(/[{,\s]['"]?(\$[a-zA-Z]+)['"]?\s*:/g)].map((m) => m[1]);
}

const sources = [
  ...readdirSync(join(racine, 'server', 'src')).map((f) => join(racine, 'server', 'src', f)),
  ...readdirSync(join(racine, 'partage')).map((f) => join(racine, 'partage', f)),
].filter((f) => f.endsWith('.js'));

describe('Opérateurs MongoDB vérifiés sur MongoDB 4.4.29', () => {
  it('repère les opérateurs, pas les chemins de champ', () => {
    expect(operateursEmployes("x = { $set: { niveau: { $max: ['$niveau', '$$a'] } }, 'b': 1, \"$inc\": 2 };")).toEqual([
      '$set',
      '$max',
      '$inc',
    ]);
  });

  it('le code serveur et partagé n’emploie que des opérateurs vérifiés sur une vraie base', () => {
    const employes = new Set(sources.flatMap((f) => operateursEmployes(readFileSync(f, 'utf8'))));
    expect(employes.size).toBeGreaterThan(5);
    const inconnus = [...employes].filter((op) => !OPERATEURS_ADMIS.includes(op));
    expect(inconnus, 'opérateur sans exemple exécuté sur MongoDB 4.4 : l’ajouter à EXEMPLES_OPERATEURS (test/operateursMongo.js)').toEqual([]);
  });

  it('chaque opérateur admis a au moins un exemple exécutable (contexte, résultat attendu)', () => {
    for (const [operateur, exemples] of Object.entries(EXEMPLES_OPERATEURS)) {
      expect(operateur).toMatch(/^\$[a-zA-Z]+$/);
      expect(exemples.length, operateur).toBeGreaterThan(0);
      for (const e of exemples) {
        expect(typeof e.executer, operateur).toBe('function');
        expect(e.contexte, operateur).toBeTruthy();
        expect(e, operateur).toHaveProperty('attendu');
      }
    }
  });

  it('la liste ne garde aucun opérateur qui n’est plus employé', () => {
    const employes = new Set(sources.flatMap((f) => operateursEmployes(readFileSync(f, 'utf8'))));
    expect(OPERATEURS_ADMIS.filter((op) => !employes.has(op))).toEqual([]);
  });
});
