// Écart de version MongoDB local / production : sur un processeur sans AVX, les tests d'intégration tournent sur
// MongoDB 4.4 (scripts/preparer-mongodb.sh) alors que la production est MongoDB 8 (vérifié seulement par la CI).
// Pour que ce test local reste représentatif, le code serveur ne doit employer que des opérateurs MongoDB présents
// et de même sens dans les DEUX versions : tout nouvel opérateur fait échouer ce test tant qu'il n'a pas été
// vérifié dans la documentation de MongoDB 4.4 ET 8.0, puis ajouté ci-dessous.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Opérateurs disponibles à l'identique de MongoDB 4.4 à 8.0 (mises à jour, requêtes, agrégation).
export const OPERATEURS_4_4_ET_8 = [
  '$add', '$concatArrays', '$cond', '$each', '$exists', '$ifNull', '$in', '$inc', '$let', '$literal', '$lt', '$lte',
  '$max', '$ne', '$or', '$push', '$set', '$setOnInsert', '$slice',
];

// Opérateurs employés : clés d'objet `$xxx:` (les chemins de champ '$niveau' et variables '$$x' sont des valeurs).
export function operateursEmployes(code) {
  const sansCommentaires = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return [...sansCommentaires.matchAll(/[{,\s]['"]?(\$[a-zA-Z]+)['"]?\s*:/g)].map((m) => m[1]);
}

const sources = [
  ...readdirSync(join(racine, 'server', 'src')).map((f) => join(racine, 'server', 'src', f)),
  ...readdirSync(join(racine, 'partage')).map((f) => join(racine, 'partage', f)),
].filter((f) => f.endsWith('.js'));

describe('Compatibilité MongoDB 4.4 (tests locaux sans AVX) et 8 (production)', () => {
  it('repère les opérateurs, pas les chemins de champ', () => {
    expect(operateursEmployes("x = { $set: { niveau: { $max: ['$niveau', '$$a'] } }, 'b': 1, \"$inc\": 2 };")).toEqual([
      '$set',
      '$max',
      '$inc',
    ]);
  });

  it('le code serveur et partagé n’emploie que des opérateurs vérifiés dans les deux versions', () => {
    const employes = new Set(sources.flatMap((f) => operateursEmployes(readFileSync(f, 'utf8'))));
    expect(employes.size).toBeGreaterThan(5);
    const inconnus = [...employes].filter((op) => !OPERATEURS_4_4_ET_8.includes(op));
    expect(inconnus, 'opérateur à vérifier dans MongoDB 4.4 et 8.0 puis à ajouter à OPERATEURS_4_4_ET_8').toEqual([]);
  });

  it('la liste ne garde aucun opérateur qui n’est plus employé', () => {
    const employes = new Set(sources.flatMap((f) => operateursEmployes(readFileSync(f, 'utf8'))));
    expect(OPERATEURS_4_4_ET_8.filter((op) => !employes.has(op))).toEqual([]);
  });
});
