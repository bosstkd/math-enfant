import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { DELAI_SCRIPTS_MS, fichiersDeScripts } from './test/delaisScripts.js';

// Deux projets (story #253) : « scripts » = chaque fichier de test qui lance des scripts bash (détecté d'après sa
// source, aucune liste à tenir), avec un délai explicite de DELAI_SCRIPTS_MS pour chaque test et crochet ; « unitaires »
// = tout le reste, délais par défaut de Vitest. Vérifié par test/delaisScripts.test.js.
export const FICHIERS_SCRIPTS = fichiersDeScripts(fileURLToPath(new URL('./test', import.meta.url)));

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'scripts', include: FICHIERS_SCRIPTS, testTimeout: DELAI_SCRIPTS_MS, hookTimeout: DELAI_SCRIPTS_MS },
      },
      { extends: true, test: { name: 'unitaires', include: ['test/**/*.test.js'], exclude: FICHIERS_SCRIPTS } },
    ],
  },
});
