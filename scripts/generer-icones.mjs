#!/usr/bin/env node
// Fabrique les icônes de l'application installable (story #244) à partir de la mascotte Pilou existante
// (client/src/components/Mascotte.jsx, expression « contente ») : aucun dessin recopié, aucune ressource externe.
//   cd client && node ../scripts/generer-icones.mjs [dossier]   (défaut : client/public/icons)
// Le dessin SVG est rendu par React (Vite en mode SSR), posé sur le fond de la charte (--couleur-creme) puis
// photographié par Chromium (Playwright) à la taille exacte de chaque icône. Icône « maskable » : mascotte entière
// dans le disque central de 80 % (zone de sécurité). Icônes versionnées ; contrôlées par client/test/application.test.js.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

// Part du côté occupée par le carré 100 × 100 du dessin de la mascotte, par icône.
export const ICONES_A_FABRIQUER = [
  { fichier: 'icone-192.png', cote: 192, echelle: 0.86, arrondi: 0.22 },
  { fichier: 'icone-512.png', cote: 512, echelle: 0.86, arrondi: 0.22 },
  // Disque de sécurité de diamètre 80 % : le point dessiné le plus éloigné du centre est à 0,36 du côté (< 0,40,
  // mesuré par client/test/application.test.js) ; fond plein (le système découpe sa propre forme).
  { fichier: 'icone-maskable-512.png', cote: 512, echelle: 0.76, arrondi: 0 },
  // iOS arrondit lui-même les coins : fond plein.
  { fichier: 'apple-touch-icon-180.png', cote: 180, echelle: 0.8, arrondi: 0 },
];

/** Page HTML d'une icône : fond de la charte (coins arrondis ou plein), dessin centré. */
export function pageIcone(svgMascotte, { cote, echelle, arrondi }, fond) {
  const taille = Math.round(cote * echelle);
  const marge = Math.round((cote - taille) / 2);
  const svg = svgMascotte.replace(/<svg\b[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${taille}" height="${taille}">`);
  return `<!doctype html><html><body style="margin:0;background:transparent">
<div id="icone" style="width:${cote}px;height:${cote}px;background:${fond};border-radius:${Math.round(cote * arrondi)}px;position:relative">
<div style="position:absolute;left:${marge}px;top:${marge}px;width:${taille}px;height:${taille}px">${svg}</div></div></body></html>`;
}

async function fabriquer(dossier) {
  const client = process.cwd();
  const require = createRequire(join(client, 'package.json'));
  const { createServer } = await import(require.resolve('vite'));
  const { createElement } = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { chromium } = require('@playwright/test');
  const { couleursManifeste } = await import(join(client, 'pwa.js'));
  const vite = await createServer({ root: client, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  let html;
  try {
    const { default: Mascotte } = await vite.ssrLoadModule('/src/components/Mascotte.jsx');
    html = renderToStaticMarkup(createElement(Mascotte, { expression: 'contente' }));
  } finally {
    await vite.close();
  }
  const svg = /<svg class="mascotte__dessin"[\s\S]*?<\/svg>/.exec(html)?.[0];
  if (!svg) throw new Error('Dessin de la mascotte introuvable');
  const fond = couleursManifeste().background_color;
  mkdirSync(dossier, { recursive: true });
  const navigateur = await chromium.launch();
  try {
    for (const icone of ICONES_A_FABRIQUER) {
      const page = await navigateur.newPage({ viewport: { width: icone.cote, height: icone.cote }, deviceScaleFactor: 1 });
      await page.setContent(pageIcone(svg, icone, fond));
      writeFileSync(join(dossier, icone.fichier), await page.locator('#icone').screenshot({ omitBackground: true }));
      await page.close();
      console.log(`${icone.fichier} : ${icone.cote} × ${icone.cote}`);
    }
  } finally {
    await navigateur.close();
  }
}

if (process.argv[1]?.endsWith('generer-icones.mjs')) {
  await fabriquer(process.argv[2] ?? join(process.cwd(), 'public/icons'));
}
