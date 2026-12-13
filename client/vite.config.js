import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// BASE_HREF : préfixe d'URL sous lequel l'interface est servie (ex. /test/les-maths-en-jouant/).
function normaliserBase(valeur) {
  let base = (valeur || '/').trim();
  if (!base.startsWith('/')) base = `/${base}`;
  if (!base.endsWith('/')) base = `${base}/`;
  return base;
}

export default defineConfig({
  base: normaliserBase(process.env.BASE_HREF),
  plugins: [react()],
  server: {
    // Référentiel commun client/serveur (../partage) : lisible par le serveur de développement.
    fs: { allow: ['.', '../partage'] },
    proxy: { '/api': `http://localhost:${Number(process.env.PORT) || 3000}` },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.js'],
  },
});
