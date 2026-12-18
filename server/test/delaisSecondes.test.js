// Story #266 : les délais d'attente des scripts bash sont comparés à `SECONDS` (entier, compté en secondes entières
// depuis le lancement du script). « [ "$SECONDS" -lt "$fin" ] » (ou « -ge ») déclarait le délai dépassé jusqu'à une
// seconde trop tôt (fin calculée au milieu d'une seconde) : le délai réel pouvait être inférieur à celui annoncé.
// Règle : on attend tant que `SECONDS -le fin` (on abandonne quand `SECONDS -gt fin`), comme attente-services.sh.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const IGNORES = new Set(['node_modules', '.git', 'dist']);

/** Lignes (1-indexées) d'un script bash où `$SECONDS` est comparé à une échéance par -lt ou -ge. */
export function comparaisonsTropCourtes(texte) {
  const motif = /"?\$\{?SECONDS\}?"?\s+-(lt|ge)\b|-(gt|le)\s+"?\$\{?SECONDS\}?"?/;
  return texte.split('\n').flatMap((ligne, i) => (!ligne.trim().startsWith('#') && motif.test(ligne) ? [i + 1] : []));
}

function scriptsBash(dossier, liste = []) {
  for (const nom of readdirSync(dossier)) {
    if (IGNORES.has(nom)) continue;
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) scriptsBash(chemin, liste);
    else if (nom.endsWith('.sh') || dossier.endsWith('.githooks')) liste.push(chemin);
  }
  return liste;
}

describe('délais des scripts en secondes entières', () => {
  it('le détecteur reconnaît les comparaisons trop courtes', () => {
    expect(comparaisonsTropCourtes('[ "$SECONDS" -lt "$fin" ] || return 1')).toEqual([1]);
    expect(comparaisonsTropCourtes('if [ "$SECONDS" -ge "$fin" ]; then')).toEqual([1]);
    expect(comparaisonsTropCourtes('[ "$fin" -gt "$SECONDS" ]')).toEqual([1]);
    expect(comparaisonsTropCourtes('[ "$SECONDS" -le "$fin" ] || break\nif [ "$SECONDS" -gt "$fin" ]; then')).toEqual([]);
    expect(comparaisonsTropCourtes('# ancien : [ "$SECONDS" -lt "$fin" ]')).toEqual([]);
  });

  it('aucun script du dépôt n’abandonne une attente avant la fin de la dernière seconde annoncée', () => {
    const fichiers = scriptsBash(racine);
    expect(fichiers.map((f) => relative(racine, f))).toEqual(
      expect.arrayContaining(['scripts/verifier-compose-devpilot.sh', 'scripts/preuve-wsl2-redeploiement.sh', 'scripts/preuve-demarrer-app.sh']),
    );
    const ecarts = fichiers.flatMap((f) =>
      comparaisonsTropCourtes(readFileSync(f, 'utf8')).map((n) => `${relative(racine, f)}:${n}`),
    );
    expect(ecarts).toEqual([]);
  });
});
