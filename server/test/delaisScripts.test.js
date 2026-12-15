// Story #253 : tous les tests de server/test/ qui lancent des scripts bash (commandes simulées) ont un délai explicite,
// pas seulement ceux déjà vus en échec sous charge. Le délai vient du projet Vitest « scripts » (vitest.config.js),
// où chaque fichier concerné est rangé d'office d'après sa source ; aucun délai plus court n'y est écrit.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import config, { FICHIERS_SCRIPTS } from '../vitest.config.js';
import { DELAI_SCRIPTS_MS, delaisTropCourts, fichiersDeScripts, lanceDesScripts } from './delaisScripts.js';

const dossierTests = dirname(fileURLToPath(import.meta.url));
const projet = (nom) => config.test.projects.find((p) => p.test.name === nom).test;

describe('détection des tests qui lancent des scripts bash', () => {
  it('processus lancé + bash ou fichier .sh cité', () => {
    expect(lanceDesScripts("spawnSync('bash', [join(racine, 'scripts/demarrer-dev.sh')])")).toBe(true);
    expect(lanceDesScripts("execFileSync(join(racine, 'scripts/etat-docker.sh'))")).toBe(true);
    expect(lanceDesScripts("const r = spawn(\"bash\", ['-c', commande]);")).toBe(true);
    expect(lanceDesScripts("readFileSync('scripts/demarrer-dev.sh')")).toBe(false); // relu, jamais lancé
    expect(lanceDesScripts("spawnSync(process.execPath, ['src/index.js'])")).toBe(false); // node, pas bash
  });

  it('les fichiers de scripts connus sont détectés (dont ceux qui n’avaient aucun délai)', () => {
    const fichiers = fichiersDeScripts(dossierTests);
    for (const f of ['scripts', 'preuveWsl2', 'constatBouton', 'mongoE2e', 'preuveMongo44', 'preuveMiseEnService', 'preuveDemarrerApp',
      'demarrageDev', 'demarrerApp', 'sondeVolume', 'empreinteE2e', 'clonePropre']) {
      expect(fichiers, f).toContain(`test/${f}.test.js`);
    }
  });
});

describe('vitest.config.js : projet « scripts » avec un délai explicite', () => {
  it('chaque fichier qui lance des scripts bash est dans le projet « scripts » (délais tests et crochets)', () => {
    expect(DELAI_SCRIPTS_MS).toBeGreaterThanOrEqual(60_000);
    const scripts = projet('scripts');
    expect(scripts.include).toEqual(fichiersDeScripts(dossierTests));
    expect(scripts.include).toEqual(FICHIERS_SCRIPTS);
    expect(scripts.testTimeout).toBe(DELAI_SCRIPTS_MS);
    expect(scripts.hookTimeout).toBe(DELAI_SCRIPTS_MS);
  });

  it('les autres fichiers forment le projet « unitaires » ; aucun test oublié ni compté deux fois', () => {
    const unitaires = projet('unitaires');
    expect(unitaires.include).toEqual(['test/**/*.test.js']);
    expect(unitaires.exclude).toEqual(FICHIERS_SCRIPTS);
    expect(config.test.projects.map((p) => p.test.name)).toEqual(['scripts', 'unitaires']);
  });

  it('ce test tourne lui-même avec le délai de son projet', ({ task }) => {
    const attendu = FICHIERS_SCRIPTS.includes('test/delaisScripts.test.js') ? DELAI_SCRIPTS_MS : 5_000;
    expect(task.timeout).toBe(attendu);
  });
});

describe('aucun délai plus court que DELAI_SCRIPTS_MS dans les fichiers de scripts', () => {
  it('ni test (`}, n)`), ni describe/processus (`timeout: n`) sous le délai commun', () => {
    // ce fichier-ci est écarté : ses exemples de délais courts (ci-dessous) sont des données de test
    const trouves = FICHIERS_SCRIPTS.filter((f) => f !== 'test/delaisScripts.test.js').flatMap((f) =>
      delaisTropCourts(readFileSync(join(dossierTests, '..', f), 'utf8')).map(({ ligne, valeur }) => `${f}:${ligne} (${valeur} ms)`));
    expect(trouves).toEqual([]);
  });

  it('détecteur : délais courts trouvés, intervalle de sondage et délais longs ignorés', () => {
    const source = [
      "it('a', () => {", '}, 20000);', 'spawnSync("bash", [], { timeout: 30_000 });', 'setInterval(() => {}, 50);',
      "describe('b', { timeout: 60_000 }, () => {});", '}, 120_000);', '}, DELAI_SCRIPTS_MS);',
    ].join('\n');
    expect(delaisTropCourts(source)).toEqual([{ ligne: 2, valeur: 20000 }, { ligne: 3, valeur: 30000 }]);
  });

  it('tous les fichiers de test sont des .test.js lus par l’un des deux projets', () => {
    const tests = readdirSync(dossierTests).filter((f) => f.endsWith('.test.js'));
    expect(tests.length).toBeGreaterThan(FICHIERS_SCRIPTS.length);
  });
});
