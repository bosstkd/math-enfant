import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { htmlApplication, optionsPwa } from './pwa.js';

// BASE_HREF : préfixe d'URL sous lequel l'interface est servie (ex. /test/les-maths-en-jouant/).
function normaliserBase(valeur) {
  let base = (valeur || '/').trim();
  if (!base.startsWith('/')) base = `/${base}`;
  if (!base.endsWith('/')) base = `${base}/`;
  return base;
}

const base = normaliserBase(process.env.BASE_HREF);

// Relais de l'API (développement et « vite preview ») : <base>api/… → http://127.0.0.1:PORT/api/… (préfixe retiré,
// comme nginx). Les tests navigateur (playwright.config.js) y branchent l'API réelle de server/e2e/apiE2e.js.
export function relaisApi(prefixe, port) {
  return {
    [`${prefixe}api`]: {
      target: `http://127.0.0.1:${port}`,
      rewrite: (chemin) => chemin.slice(prefixe.length - 1),
    },
  };
}
const relais = relaisApi(base, Number(process.env.PORT) || 3000);

export default defineConfig({
  base,
  // Application installable (story #244) : manifeste, icônes et service worker (pwa.js).
  plugins: [react(), htmlApplication(), VitePWA(optionsPwa(base))],
  server: {
    // Référentiel commun client/serveur (../partage) : lisible par le serveur de développement.
    fs: { allow: ['.', '../partage'] },
    proxy: relais,
  },
  preview: { proxy: relais },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.js'],
    // Tests rendant toute l'application (série de 5 calculs jouée, ~1–2 s seuls) : le délai par défaut de 5 s
    // était dépassé sous charge (répétition de l'image tests après Playwright : Panier « 4 sur 5 » à 5,1 s).
    // Délai seul allongé : aucun test retiré ni repris (testé par test/delaisVitest.test.js).
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
