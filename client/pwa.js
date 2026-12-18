// Application installable (story #244) : manifeste web, icônes de la mascotte et service worker (vite-plugin-pwa,
// stratégie « generateSW »). Importé par vite.config.js (build) et par les tests (test/application.test.js,
// e2e/application.pwa.js) : une seule source pour les noms, les couleurs et les icônes.
//
// Couleurs = jetons de la charte (src/theme.css, story #236), relus dans le fichier : jamais recopiées ici.
// Service worker SANS skipWaiting ni clientsClaim : une nouvelle version est téléchargée et installée en arrière-plan,
// puis attend la fermeture de tous les onglets (lancement suivant) ; aucune page n'est rechargée ni interrompue.
// La page qui l'enregistre n'est contrôlée qu'au chargement suivant. Hors ligne (story #246) : enveloppe précachée,
// navigation → index.html, API en réseau seul. Enregistré seulement dans le build de production
// (src/services/applicationInstallable.js) : rien en développement ni dans les tests jsdom.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = dirname(fileURLToPath(import.meta.url));

export const NOM_APPLICATION = 'Les Maths en Jouant';
export const NOM_COURT = 'Maths en Jouant';
export const FICHIER_MANIFESTE = 'manifest.webmanifest';
export const FICHIER_SERVICE_WORKER = 'sw.js';
// Jetons de la charte : barre du système (theme_color) et écran de lancement (background_color).
export const JETONS_COULEURS = { theme_color: '--couleur-or', background_color: '--couleur-creme' };

// Icônes versionnées dans public/icons (fabriquées par scripts/generer-icones.mjs à partir de la mascotte).
export const ICONES = [
  { src: 'icons/icone-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: 'icons/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: 'icons/icone-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
];
export const ICONE_APPLE = { src: 'icons/apple-touch-icon-180.png', sizes: '180x180', type: 'image/png' };
// Zone de sécurité d'une icône « maskable » : disque centré de diamètre 80 % du côté.
export const ZONE_SECURITE_MASKABLE = 0.8;

export const lireTheme = () => readFileSync(join(ici, 'src/theme.css'), 'utf8');

/** Valeur (hex) d'un jeton `--couleur-*` de la charte ; absent → erreur. */
export function jetonCharte(css, nom) {
  const m = new RegExp(`${nom}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(css);
  if (!m) throw new Error(`Jeton de charte introuvable : ${nom}`);
  return m[1].toLowerCase();
}

/** Couleurs du manifeste d'après la charte. */
export function couleursManifeste(css = lireTheme()) {
  return Object.fromEntries(Object.entries(JETONS_COULEURS).map(([champ, jeton]) => [champ, jetonCharte(css, jeton)]));
}

/** Manifeste web : `base` = préfixe de l'application (« / » par défaut, BASE_HREF au build). */
export function manifeste(base = '/', css = lireTheme()) {
  return {
    id: base,
    name: NOM_APPLICATION,
    short_name: NOM_COURT,
    description: 'Additions, soustractions, multiplications et divisions en jouant, pour les enfants de 6 à 10 ans.',
    lang: 'fr',
    dir: 'ltr',
    start_url: base,
    scope: base,
    display: 'standalone',
    orientation: 'any',
    ...couleursManifeste(css),
    icons: ICONES.map((icone) => ({ ...icone })),
  };
}

// Fichiers du build mis en cache à l'installation du service worker (+ manifeste et icônes, ajoutés par le plugin).
export const GLOBS_PRECACHE = ['**/*.{js,css,html,svg,png,woff2,wav}'];
// Extensions attendues dans la liste de précache d'un build (vérifié par test/application.test.js et e2e).
export const EXTENSIONS_PRECACHE = ['html', 'js', 'css', 'woff2', 'wav', 'png', 'webmanifest'];
// Appels d'API (« <base>api/… ») : exclus du repli de navigation et servis en NetworkOnly.
export const MOTIF_API = /\/api\//;

/** Options de vite-plugin-pwa. */
export function optionsPwa(base = '/', css = lireTheme()) {
  return {
    strategies: 'generateSW',
    registerType: 'prompt', // jamais de mise à jour forcée (pas de skipWaiting)
    injectRegister: false, // enregistrement par src/services/applicationInstallable.js (production seulement)
    filename: FICHIER_SERVICE_WORKER,
    manifestFilename: FICHIER_MANIFESTE,
    includeAssets: [ICONE_APPLE.src],
    manifest: manifeste(base, css),
    devOptions: { enabled: false },
    workbox: {
      skipWaiting: false,
      clientsClaim: false,
      cleanupOutdatedCaches: true,
      // Précache à l'installation (story #246) : enveloppe (html, js, css) et ressources statiques — illustrations
      // et mascotte (SVG, souvent intégrés au js en data:), police, sons, icônes, manifeste. Jamais d'adresse externe.
      globPatterns: GLOBS_PRECACHE,
      // Toute navigation (même hors ligne, même vers une route profonde) reçoit l'enveloppe ; jamais l'API.
      navigateFallback: 'index.html',
      navigateFallbackDenylist: [MOTIF_API],
      // API (progrès, réglages, album) : réseau seulement, jamais lue ni écrite dans un cache. Hors ligne, l'appel
      // échoue comme sans service worker : la file d'envois (#178) et la fusion (#179) prennent le relais.
      runtimeCaching: [{ urlPattern: MOTIF_API, handler: 'NetworkOnly' }],
    },
  };
}

/** Remplace %COULEUR_THEME% et %NOM_COURT% de index.html (meta theme-color, titre court iOS). */
export function htmlApplication(css = lireTheme()) {
  return {
    name: 'html-application-installable',
    // « pre » : avant le remplacement %VAR% des variables d'environnement par Vite.
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replaceAll('%COULEUR_THEME%', couleursManifeste(css).theme_color).replaceAll('%NOM_COURT%', NOM_COURT),
    },
  };
}

/** Adresses de la liste de précache d'un sw.js généré par Workbox (`url:"…"` minifié ou `"url": "…"`). */
export function urlsPrecache(sw) {
  return [...sw.matchAll(/["']?url["']?\s*:\s*["']([^"']+)["']/g)].map((m) => m[1]);
}

/**
 * Première adresse de la fenêtre d'application (`--app`) des tests (story #299) : un fichier statique dans la portée
 * (icône 192), jamais une page de l'application. Chromium charge cette adresse avant que le test puisse simuler
 * l'API : une page de l'application y interrogerait le relais de « vite preview » (port 3000 par défaut) et un
 * service local qui y répond l'enverrait ailleurs (`/parent`, `/joueurs`) en écrivant dans le stockage.
 */
export function adresseFenetreApplication(base) {
  return new URL(ICONES[0].src, base).href;
}

/** Vrai si `adresse` (absolue ou relative à `origine`) sort de l'origine de l'application (data: et blob: exclus). */
export function adresseExterne(adresse, origine) {
  if (/^(data|blob):/i.test(adresse)) return false;
  return new URL(adresse, origine).origin !== new URL(origine).origin;
}
