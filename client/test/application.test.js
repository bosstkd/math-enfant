// @vitest-environment node
// Application installable (story #244) : manifeste, icônes de la mascotte, index.html et enregistrement du service
// worker. Le comportement dans un vrai navigateur est vérifié par e2e/application.pwa.js (Chromium).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { lirePng } from '../e2e/png.js';
import {
  FICHIER_MANIFESTE,
  FICHIER_SERVICE_WORKER,
  ICONE_APPLE,
  ICONES,
  NOM_APPLICATION,
  NOM_COURT,
  ZONE_SECURITE_MASKABLE,
  EXTENSIONS_PRECACHE,
  GLOBS_PRECACHE,
  MOTIF_API,
  adresseExterne,
  couleursManifeste,
  htmlApplication,
  jetonCharte,
  manifeste,
  optionsPwa,
  urlsPrecache,
} from '../pwa.js';
import { FICHIER_SERVICE_WORKER as FICHIER_ENREGISTRE, enregistrerServiceWorker } from '../src/services/applicationInstallable.js';
import { ICONES_A_FABRIQUER } from '../../scripts/generer-icones.mjs';

const client = join(dirname(fileURLToPath(import.meta.url)), '..');
const lire = (chemin) => readFileSync(join(client, chemin), 'utf8');
const theme = lire('src/theme.css');

describe('manifeste web', () => {
  it('noms, id/start_url/scope « / », standalone, orientation libre', () => {
    expect(manifeste('/', theme)).toMatchObject({
      name: 'Les Maths en Jouant',
      short_name: 'Maths en Jouant',
      id: '/',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'any',
      lang: 'fr',
    });
    expect([NOM_APPLICATION, NOM_COURT]).toEqual(['Les Maths en Jouant', 'Maths en Jouant']);
  });

  it('sous un préfixe (BASE_HREF) : id, start_url et scope = le préfixe (start_url dans la portée)', () => {
    const m = manifeste('/test/les-maths-en-jouant/', theme);
    expect([m.id, m.start_url, m.scope]).toEqual(Array(3).fill('/test/les-maths-en-jouant/'));
  });

  it('couleurs issues des jetons de la charte (theme.css), jamais recopiées', () => {
    expect(couleursManifeste(theme)).toEqual({
      theme_color: jetonCharte(theme, '--couleur-or'),
      background_color: jetonCharte(theme, '--couleur-creme'),
    });
    expect(manifeste('/', ':root { --couleur-or: #123456; --couleur-creme: #abcdef; }')).toMatchObject({ theme_color: '#123456', background_color: '#abcdef' });
    expect(() => jetonCharte(theme, '--couleur-absente')).toThrow(/introuvable/);
    expect(lire('pwa.js')).not.toMatch(/#[0-9a-f]{6}\b/i);
  });

  it('icônes 192, 512 et 512 maskable, chemins relatifs ; aucune adresse externe', () => {
    const { icons } = manifeste('/', theme);
    expect(icons.map((i) => [i.sizes, i.purpose])).toEqual([['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']]);
    expect(JSON.stringify(manifeste('/', theme))).not.toMatch(/https?:|\/\//);
  });
});

describe('service worker (vite-plugin-pwa)', () => {
  const options = optionsPwa('/', theme);

  it('generateSW sans skipWaiting ni clientsClaim forcés, enregistrement par l’application', () => {
    expect(options.strategies).toBe('generateSW');
    expect(options.registerType).toBe('prompt');
    expect(options.workbox).toMatchObject({ skipWaiting: false, clientsClaim: false });
    expect(options.injectRegister).toBe(false);
    expect(options.devOptions.enabled).toBe(false);
    expect([options.filename, options.manifestFilename]).toEqual([FICHIER_SERVICE_WORKER, FICHIER_MANIFESTE]);
    expect(FICHIER_ENREGISTRE).toBe(FICHIER_SERVICE_WORKER);
  });

  it('API en réseau seul (NetworkOnly, aucun cache), exclue du repli de navigation ; aucune adresse externe', () => {
    expect(options.workbox.runtimeCaching).toEqual([{ urlPattern: MOTIF_API, handler: 'NetworkOnly' }]);
    expect(options.workbox.runtimeCaching.every((r) => r.handler === 'NetworkOnly' && !r.options)).toBe(true);
    for (const url of ['/test/les-maths-en-jouant/api/profils/x/progression', '/api/sante']) expect(MOTIF_API.test(url), url).toBe(true);
    for (const url of ['/test/les-maths-en-jouant/', '/operation/addition', '/assets/index.js']) expect(MOTIF_API.test(url), url).toBe(false);
    expect(options.workbox.navigateFallbackDenylist.some((re) => re.test('/test/les-maths-en-jouant/api/profils'))).toBe(true);
    const texte = JSON.stringify(options, (_, v) => (v instanceof RegExp ? String(v) : v));
    expect(texte).not.toMatch(/https?:/);
  });

  it('précache à l’installation : enveloppe (html, js, css), illustrations, police, sons, icônes ; repli de navigation index.html', () => {
    expect(options.workbox.globPatterns).toEqual(GLOBS_PRECACHE);
    const extensions = /\{(.+)\}/.exec(GLOBS_PRECACHE[0])[1].split(',');
    for (const ext of ['html', 'js', 'css', 'svg', 'png', 'woff2', 'wav']) expect(extensions, ext).toContain(ext);
    expect(EXTENSIONS_PRECACHE.filter((e) => e !== 'webmanifest').every((e) => extensions.includes(e))).toBe(true);
    expect(options.workbox.navigateFallback).toBe('index.html');
    expect(options.includeAssets).toContain(ICONE_APPLE.src);
  });

  it('vite.config.js branche le plugin avec le préfixe de build et le remplacement de index.html', () => {
    const config = lire('vite.config.js');
    expect(config).toContain('VitePWA(optionsPwa(base))');
    expect(config).toContain('htmlApplication()');
  });

  it('urlsPrecache lit la liste de précache (minifiée ou non) ; adresseExterne', () => {
    expect(urlsPrecache('precacheAndRoute([{url:"index.html",revision:"1"},{ "url": "icons/a.png", "revision": null }])')).toEqual(['index.html', 'icons/a.png']);
    const origine = 'http://127.0.0.1:4173/test/';
    expect(adresseExterne('assets/a.js', origine)).toBe(false);
    expect(adresseExterne('http://127.0.0.1:4173/api/sante', origine)).toBe(false);
    expect(adresseExterne('data:image/svg+xml,<svg/>', origine)).toBe(false);
    expect(adresseExterne('https://fonts.example.com/a.woff2', origine)).toBe(true);
    expect(adresseExterne('//cdn.example.com/a.js', origine)).toBe(true);
  });
});

describe('enregistrement du service worker (build de production seulement)', () => {
  it('production : sw.js enregistré sous le préfixe, portée = préfixe', async () => {
    const register = vi.fn(() => Promise.resolve('enregistre'));
    const navigateur = { serviceWorker: { register } };
    await expect(enregistrerServiceWorker({ production: true, base: '/p/', navigateur })).resolves.toBe('enregistre');
    expect(register).toHaveBeenCalledWith('/p/sw.js', { scope: '/p/' });
  });

  it('développement ou tests : rien ; navigateur sans service worker : rien ; échec silencieux', async () => {
    const register = vi.fn(() => Promise.reject(new Error('refus')));
    expect(enregistrerServiceWorker({ production: false, navigateur: { serviceWorker: { register } } })).toBeNull();
    expect(register).not.toHaveBeenCalled();
    expect(enregistrerServiceWorker({ production: true, navigateur: {} })).toBeNull();
    await expect(enregistrerServiceWorker({ production: true, navigateur: { serviceWorker: { register } } })).resolves.toBeNull();
  });

  it('main.jsx l’appelle avec import.meta.env.PROD et le préfixe ; build forcé en production', () => {
    expect(lire('src/main.jsx')).toContain('enregistrerServiceWorker({ production: import.meta.env.PROD, base: import.meta.env.BASE_URL })');
    expect(JSON.parse(lire('package.json')).scripts.build).toBe('NODE_ENV=production vite build');
  });
});

describe('index.html : application installable', () => {
  const html = lire('index.html');

  it('meta theme-color (jeton de la charte), apple-touch-icon, apple-mobile-web-app-capable, titre court', () => {
    expect(html).toContain('<meta name="theme-color" content="%COULEUR_THEME%" />');
    expect(html).toContain(`<link rel="apple-touch-icon" sizes="${ICONE_APPLE.sizes}" href="/${ICONE_APPLE.src}" />`);
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="%NOM_COURT%" />');
    expect(html).not.toMatch(/https?:\/\//);
  });

  it('htmlApplication remplace la couleur et le titre court avant Vite', () => {
    const plugin = htmlApplication(theme);
    expect(plugin.transformIndexHtml.order).toBe('pre');
    const resultat = plugin.transformIndexHtml.handler(html);
    expect(resultat).toContain(`content="${couleursManifeste(theme).theme_color}"`);
    expect(resultat).toContain(`content="${NOM_COURT}"`);
    expect(resultat).not.toMatch(/%[A-Z_]+%/);
  });
});

describe('icônes de la mascotte (public/icons)', () => {
  const fond = couleursManifeste(theme).background_color;
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const ecart = (p, i, [r, v, b]) => Math.abs(p[i] - r) + Math.abs(p[i + 1] - v) + Math.abs(p[i + 2] - b);
  const icone = (src) => lirePng(readFileSync(join(client, 'public', src)));
  const toutes = [...ICONES, ICONE_APPLE];

  it.each(toutes.map((i) => [i.src, i.sizes]))('%s : PNG %s', (src, taille) => {
    const { largeur, hauteur } = icone(src);
    expect(`${largeur}x${hauteur}`).toBe(taille);
  });

  it('chaque icône est fabriquée par scripts/generer-icones.mjs', () => {
    expect(ICONES_A_FABRIQUER.map((i) => `icons/${i.fichier}`).sort()).toEqual(toutes.map((i) => i.src).sort());
  });

  it.each(toutes.map((i) => [i.src]))('%s : la mascotte (plumage brun) sur le fond de la charte', (src) => {
    const { largeur, hauteur, pixels } = icone(src);
    const centre = ((hauteur >> 1) * largeur + (largeur >> 1)) * 4;
    const plumage = rgb('#a47148');
    let brun = 0;
    for (let i = 0; i < pixels.length; i += 4) if (ecart(pixels, i, plumage) < 12) brun += 1;
    expect(brun / (largeur * hauteur)).toBeGreaterThan(0.05);
    expect(ecart(pixels, centre, rgb(fond))).toBeGreaterThan(48); // le centre est dessiné
  });

  it('icônes pleines (maskable, apple-touch) : fond de la charte jusqu’aux coins', () => {
    for (const src of ['icons/icone-maskable-512.png', ICONE_APPLE.src]) {
      const { pixels } = icone(src);
      expect(ecart(pixels, 0, rgb(fond)), src).toBeLessThan(6);
      expect(pixels[3], src).toBe(255);
    }
  });

  it('maskable : mascotte entière dans la zone de sécurité centrale (disque de 80 %)', () => {
    const { largeur, hauteur, pixels } = icone('icons/icone-maskable-512.png');
    const rayon = (ZONE_SECURITE_MASKABLE / 2) * largeur;
    let plusLoin = 0;
    for (let y = 0; y < hauteur; y += 1) {
      for (let x = 0; x < largeur; x += 1) {
        if (ecart(pixels, (y * largeur + x) * 4, rgb(fond)) > 48) {
          plusLoin = Math.max(plusLoin, Math.hypot(x + 0.5 - largeur / 2, y + 0.5 - hauteur / 2));
        }
      }
    }
    expect(plusLoin).toBeGreaterThan(largeur * 0.25); // la mascotte occupe bien l'icône
    expect(plusLoin).toBeLessThanOrEqual(rayon);
  });
});
