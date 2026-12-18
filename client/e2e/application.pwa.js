// Application installable (story #244), dans Chromium (playwright.application.config.js, `npm run test:application`,
// lancé par tests/lancer-tests.sh = script de test unique de la CI) : manifeste et icônes servis, service worker qui
// contrôle la page au chargement suivant, conditions d'installabilité de Chromium, lancement en mode standalone et
// aucune requête hors de l'origine de l'application.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test } from '@playwright/test';
import {
  FICHIER_MANIFESTE,
  FICHIER_SERVICE_WORKER,
  ICONE_APPLE,
  NOM_APPLICATION,
  NOM_COURT,
  adresseExterne,
  adresseFenetreApplication,
  couleursManifeste,
  urlsPrecache,
} from '../pwa.js';
import { serviceWorkerActif } from './serviceWorker.js';

const theme = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/theme.css'), 'utf8');

// L'API n'est pas utile ici : réponse 503 immédiate (l'accueil marche hors ligne), même à travers le service worker.
const sansApi = (contexte) => contexte.route('**/api/**', (route) => route.fulfill({ status: 503, body: '' }));

/** Largeur et hauteur lues dans l'en-tête IHDR d'un PNG. */
const taillePng = (octets) => `${octets.readUInt32BE(16)}x${octets.readUInt32BE(20)}`;

/** Chromium complet avec un profil persistant temporaire (supprimé à la fin). */
async function avecProfil(options, action) {
  const profil = mkdtempSync(join(tmpdir(), 'maths-application-'));
  const contexte = await chromium.launchPersistentContext(profil, { channel: 'chromium', ...options });
  try {
    await sansApi(contexte);
    await action(contexte);
  } finally {
    await contexte.close();
    rmSync(profil, { recursive: true, force: true });
  }
}

test.beforeEach(async ({ context }) => {
  await sansApi(context);
});

test('manifeste servi à la racine (application/manifest+json), noms, portée, affichage et couleurs de la charte', async ({ request, baseURL }) => {
  const base = new URL(baseURL).pathname;
  const reponse = await request.get(FICHIER_MANIFESTE);
  expect(reponse.status()).toBe(200);
  expect(reponse.headers()['content-type']).toMatch(/^application\/manifest\+json/);
  const manifeste = await reponse.json();
  expect(manifeste).toMatchObject({
    name: NOM_APPLICATION,
    short_name: NOM_COURT,
    id: base,
    start_url: base,
    scope: base,
    display: 'standalone',
    orientation: 'any',
    ...couleursManifeste(theme),
  });
  expect(manifeste.theme_color).toBe(couleursManifeste(theme).theme_color);
  // aucune adresse externe dans le manifeste (règle #236)
  expect(JSON.stringify(manifeste)).not.toMatch(/https?:|\/\//);
});

test('icônes de la mascotte : 192, 512, 512 maskable et apple-touch 180, chacune en 200 à la bonne taille', async ({ page, request }) => {
  const manifeste = await (await request.get(FICHIER_MANIFESTE)).json();
  const attendues = [['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']];
  for (const [taille, usage] of attendues) {
    expect(manifeste.icons.some((i) => i.sizes === taille && i.purpose === usage), `${taille} ${usage}`).toBe(true);
  }
  for (const icone of manifeste.icons) {
    const reponse = await request.get(icone.src);
    expect(reponse.status(), icone.src).toBe(200);
    expect(reponse.headers()['content-type'], icone.src).toBe('image/png');
    expect(taillePng(await reponse.body()), icone.src).toBe(icone.sizes);
  }
  await page.goto('./');
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect(apple).toMatch(new RegExp(`${ICONE_APPLE.src}$`));
  const reponseApple = await request.get(new URL(apple, page.url()).href);
  expect(reponseApple.status()).toBe(200);
  expect(taillePng(await reponseApple.body())).toBe(ICONE_APPLE.sizes);
  // en-tête de la page : manifeste, couleur du thème, application iOS
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', new RegExp(`${FICHIER_MANIFESTE}$`));
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', couleursManifeste(theme).theme_color);
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', NOM_COURT);
});

test('service worker enregistré : il contrôle la page à partir du chargement suivant (ni skipWaiting ni clientsClaim forcés)', async ({ page, baseURL }) => {
  await page.goto('./');
  const actif = await serviceWorkerActif(page);
  expect(actif.script).toBe(new URL(FICHIER_SERVICE_WORKER, baseURL).href);
  expect(actif.portee).toBe(baseURL);
  // premier chargement : la page n'est pas réclamée (pas de clientsClaim)
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? null)).toBe(actif.script);
  await expect(page.getByRole('navigation', { name: 'Choisir une opération' })).toBeVisible();
});

test('installabilité vérifiée par Chromium : manifeste valide, icônes 192 et 512, standalone, start_url dans la portée, service worker actif', async ({ baseURL }) => {
  // Profil persistant : Chromium refuse d'installer depuis un contexte de navigation privée (« in-incognito »).
  await avecProfil({}, async (contexte) => {
    const page = contexte.pages()[0] ?? (await contexte.newPage());
    await page.goto(baseURL);
    expect((await serviceWorkerActif(page)).etat).toBe('activated');
    const cdp = await contexte.newCDPSession(page);
    const { url, errors, data } = await cdp.send('Page.getAppManifest');
    expect(url).toBe(new URL(FICHIER_MANIFESTE, baseURL).href);
    expect(errors).toEqual([]);
    const manifeste = JSON.parse(data);
    expect(manifeste.display).toBe('standalone');
    const debut = new URL(manifeste.start_url, url).href;
    const portee = new URL(manifeste.scope, url).href;
    expect(debut.startsWith(portee)).toBe(true);
    for (const taille of ['192x192', '512x512']) expect(manifeste.icons.some((i) => i.sizes === taille), taille).toBe(true);
    // contrôle de Chromium lui-même (critères d'installation du navigateur) : aucune erreur
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);
  });
});

test('lancée en mode standalone (fenêtre d’application, sans barre de navigateur) : display-mode: standalone est vrai', async ({ baseURL }) => {
  // --app : Chromium ouvre l'adresse dans une fenêtre d'application, comme une application installée. Il la charge
  // avant que l'API simulée (sansApi) soit posée : on l'ouvre donc sur un fichier statique de la portée (icône),
  // jamais sur une page de l'application, pour qu'aucun appel d'API ne parte vers un service local quelconque
  // (port 3000 du relais de « vite preview ») avant la simulation (story #299).
  const premiere = adresseFenetreApplication(baseURL);
  await avecProfil({ args: [`--app=${premiere}`] }, async (contexte) => {
    const page = contexte.pages()[0] ?? (await contexte.waitForEvent('page'));
    await page.waitForURL(premiere);
    // aucun script de l'application n'a tourné : rien écrit dans le stockage de l'origine
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
    await page.goto(baseURL);
    await expect(page.getByRole('navigation', { name: 'Choisir une opération' })).toBeVisible();
    expect(page.url()).toBe(baseURL);
    expect(await page.evaluate(() => matchMedia('(display-mode: standalone)').matches)).toBe(true);
    expect(await page.evaluate(() => matchMedia('(display-mode: browser)').matches)).toBe(false);
  });
});

test('aucune requête vers une autre origine pendant le chargement de l’accueil et de la carte ; précache sans adresse externe', async ({ page, context, baseURL, request }) => {
  const requetes = [];
  context.on('request', (r) => requetes.push(r.url()));
  await page.goto('./');
  const carte = page.getByRole('navigation', { name: 'Choisir une opération' });
  await expect(carte).toBeVisible();
  await serviceWorkerActif(page);
  // deuxième chargement, servi par le service worker, puis un monde de la carte
  await page.reload();
  await expect(carte).toBeVisible();
  await page.getByRole('button', { name: 'Addition' }).click();
  await expect(page).toHaveURL(/operation\/addition/);
  await page.waitForLoadState('networkidle');
  expect(requetes.length).toBeGreaterThan(0);
  expect(requetes.filter((u) => adresseExterne(u, baseURL))).toEqual([]);
  // liste des fichiers mis en cache par le service worker : toutes relatives à l'application
  const sw = await (await request.get(FICHIER_SERVICE_WORKER)).text();
  const precache = urlsPrecache(sw);
  expect(precache).toEqual(expect.arrayContaining(['index.html', FICHIER_MANIFESTE, ICONE_APPLE.src]));
  expect(precache.filter((u) => adresseExterne(u, baseURL))).toEqual([]);
});
