// Ouverture et jeu hors connexion (story #246), dans Chromium, Firefox et WebKit (story #253) avec le vrai service
// worker du build (playwright.application.config.js, `npm run test:application`, lancé par tests/lancer-tests.sh et
// devpilot-verify.sh) : précache à l'installation, navigation hors ligne servie par l'enveloppe, exercice jouable
// jusqu'à la correction, réponses gardées puis synchronisées au retour du réseau (file #178, fusion #179), API jamais
// en cache, mascotte rassurante quand une donnée manque, nouvelle version jamais imposée pendant la partie.
// Aucune branche par moteur : chaque test passe par un relais local (`relaisApplication`) qui sert le build et l'API
// simulée, et que l'on coupe pour « perdre le réseau » (serveur injoignable, y compris pour le service worker).
import { expect, test as base } from '@playwright/test';
import { EXTENSIONS_PRECACHE, FICHIER_SERVICE_WORKER, urlsPrecache } from '../pwa.js';
import { MESSAGE_HORS_CONNEXION } from '../src/logique/mascotte.js';
import { resultatAffiche } from './outils.js';
import { entreesCaches, pageControlee, relaisApplication, serviceWorkerActif } from './serviceWorker.js';

const CARTE = { name: 'Choisir une opération' };
// Mots techniques qu'un enfant ne doit jamais lire.
const TECHNIQUE = /réseau|serveur|\bapi\b|http|fetch|offline|hors ligne|failed|error|\b(404|500|503)\b|ERR_/i;

// Un relais (donc une origine, un service worker et un état d'API) par test.
const test = base.extend({
  relais: async ({ baseURL }, utiliser) => {
    const relais = await relaisApplication(baseURL, { fichierServiceWorker: FICHIER_SERVICE_WORKER });
    try {
      await utiliser({ ...relais, adresse: (chemin = './') => new URL(chemin, relais.url).href });
    } finally {
      await relais.fermer();
    }
  },
});

/**
 * Retour du réseau : le serveur redevient joignable et le navigateur émet son événement « online » (bascule du
 * réseau émulé, sans navigation), comme un appareil qui retrouve sa connexion.
 */
async function retablirReseau(contexte, relais) {
  relais.retablir();
  await contexte.setOffline(true);
  await contexte.setOffline(false);
}

/** Lecture `fetch` depuis la page : 'reponse' si le serveur a répondu, 'echec' sinon. */
const essai = (page, chemin) => page.evaluate((c) => fetch(c).then(() => 'reponse', () => 'echec'), chemin);

/** Répond juste au calcul affiché puis attend la correction. */
async function repondreJuste(page) {
  await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
  await expect(page.getByRole('region', { name: 'Correction' })).toBeVisible();
}

test('précache à l’installation : enveloppe, police, sons, icônes et manifeste en cache, aucun appel d’API', async ({ page, relais }) => {
  await page.goto(relais.adresse());
  await serviceWorkerActif(page);
  const precache = urlsPrecache(await (await page.request.get(relais.adresse(FICHIER_SERVICE_WORKER))).text());
  const extensions = new Set(precache.map((u) => /\.([a-z0-9]+)$/.exec(u)?.[1]));
  for (const ext of EXTENSIONS_PRECACHE) expect([...extensions], ext).toContain(ext);
  // chaque fichier de la liste est dans le cache dès l'activation (sans l'avoir affiché)
  const enCache = (await entreesCaches(page)).map((u) => new URL(u).pathname);
  for (const fichier of precache) expect(enCache, fichier).toContain(new URL(fichier, relais.url).pathname);
  expect(enCache.filter((u) => u.includes('/api/'))).toEqual([]);
});

test('hors ligne après un premier chargement : la carte s’affiche, une route profonde aussi, et un exercice se joue jusqu’à la correction', async ({ page, relais }) => {
  await pageControlee(page, relais.adresse());
  relais.couper();
  const servies = relais.etat.requetes;
  // le serveur est bien injoignable, y compris pour le service worker (API en réseau seul)
  expect(await essai(page, 'api/sante')).toBe('echec');

  // Serveur injoignable : toute page affichée vient forcément du service worker.
  const accueil = await page.reload();
  expect(accueil.status()).toBe(200);
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await expect(page.getByRole('navigation', CARTE)).toBeVisible();

  // navigation directe vers une route de l'application, jamais en cache sous cette adresse : repli sur l'enveloppe
  const profonde = await page.goto(relais.adresse('operation/addition'));
  expect(profonde.status()).toBe(200);
  await expect(page.getByRole('img', { name: 'Niveau 1 sur 3' })).toBeVisible();
  await repondreJuste(page);
  await page.getByRole('button', { name: 'Suivant' }).click();
  // une réponse à revoir : indice puis solution, toujours hors ligne
  const juste = await resultatAffiche(page);
  await page.getByRole('group', { name: 'Réponses' }).getByRole('button').filter({ hasNotText: new RegExp(`^${juste}$`) }).first().click();
  await expect(page.getByRole('region', { name: 'Correction' })).toBeVisible();
  await page.getByRole('button', { name: 'Solution' }).click();
  await expect(page.getByRole('button', { name: 'Suivant' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(TECHNIQUE);
  expect(relais.etat.requetes).toBe(servies); // aucune requête n'a atteint le serveur depuis la coupure
  expect(page.url()).toBe(relais.adresse('operation/addition'));
});

test('progrès et album lus hors ligne : Pilou rassure, aucun message technique', async ({ page, relais }) => {
  await pageControlee(page, relais.adresse());
  relais.couper();
  for (const chemin of ['progression', 'album']) {
    const reponse = await page.goto(relais.adresse(chemin));
    expect(reponse.status(), chemin).toBe(200);
    await expect(page.getByTestId('mascotte'), chemin).toContainText(MESSAGE_HORS_CONNEXION);
    await expect(page.getByTestId('mascotte')).toHaveAttribute('data-expression', 'encourageante');
    await expect(page.locator('body'), chemin).not.toContainText(TECHNIQUE);
  }
});

test('série jouée hors ligne : gardée dans la file existante puis visible dans « Mes progrès » après reconnexion', async ({ page, context, relais }) => {
  await pageControlee(page, relais.adresse());
  relais.couper();
  await page.reload();
  await page.getByRole('button', { name: 'Addition' }).click();
  for (let i = 0; i < 5; i++) {
    await repondreJuste(page);
    await page.getByRole('button', { name: 'Suivant' }).click();
  }
  await expect(page.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  const enAttente = () => page.evaluate(() => JSON.parse(localStorage.getItem('maths-en-jouant.envois') ?? '[]').length);
  await expect.poll(enAttente).toBe(1); // file d'envois #178, aucun nouveau mécanisme
  expect(relais.api.envois).toEqual([]);

  // Retour du réseau : l'événement « online » du navigateur relance la file (renvoi.js), sans action de l'enfant.
  await retablirReseau(context, relais);
  await expect.poll(() => relais.api.envois.length).toBe(1);
  expect(relais.api.envois[0]).toMatchObject({ op: 'addition', niveau: 2, serie: { niveau: 1, bonnes: 5 } });
  await expect.poll(enAttente).toBe(0);

  // Les progrès viennent du serveur : on efface ceux du navigateur (profil et clé gardés) puis on ouvre « Mes progrès ».
  await page.evaluate(() => ['niveaux', 'series', 'totaux'].forEach((c) => localStorage.removeItem(`maths-en-jouant.${c}`)));
  await page.goto(relais.adresse('progression'));
  const ligne = page.getByTestId('progres-addition');
  await expect(ligne.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  await expect(ligne.locator('.notion')).toHaveAttribute('data-etat', 'acquise');
  await expect(page.getByTestId('mascotte')).not.toContainText(MESSAGE_HORS_CONNEXION);
});

test('API jamais en cache (réseau seul) : en ligne, la progression vient du serveur et reflète la dernière donnée', async ({ page, relais }) => {
  await pageControlee(page, relais.adresse());
  const lire = () =>
    page.evaluate(async () => {
      const profil = localStorage.getItem('maths-en-jouant.profil');
      const cle = localStorage.getItem('maths-en-jouant.cle-parent');
      const rep = await fetch(`api/profils/${profil}/progression`, { headers: { Accept: 'application/json', 'X-Cle-Parent': cle } });
      return { lecture: Number(rep.headers.get('x-lecture-serveur')), niveaux: (await rep.json()).niveaux };
    });

  relais.api.niveaux = { multiplication: 1 };
  const premiere = await lire();
  expect(premiere.niveaux).toEqual({ multiplication: 1 });
  relais.api.niveaux = { multiplication: 3 };
  const seconde = await lire();
  expect(seconde.niveaux).toEqual({ multiplication: 3 }); // dernière donnée enregistrée, jamais une copie
  expect(seconde.lecture).toBe(premiere.lecture + 1); // chaque lecture a atteint le serveur
  // la page est contrôlée par le service worker : ses requêtes passent par lui (route NetworkOnly), qui va au réseau
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  expect((await entreesCaches(page)).filter((u) => u.includes('/api/'))).toEqual([]);

  // hors ligne, la même lecture échoue (aucune réponse servie depuis un cache)
  relais.couper();
  expect(await essai(page, 'api/sante')).toBe('echec');
  await expect(lire()).rejects.toThrow();
});

test('nouvelle version : téléchargée en arrière-plan, sans rechargement ni fenêtre pendant la partie, appliquée au lancement suivant', async ({ page, context, relais }) => {
  const actif = await pageControlee(page, relais.adresse());
  // Version suivante = même sw.js + une réponse propre à l'adresse VERSION (la version installée la laisse au réseau).
  const original = await (await context.request.get(relais.adresse(FICHIER_SERVICE_WORKER))).text();
  const VERSION = '__version-du-service-worker';
  const version = (p) =>
    p.evaluate((chemin) => fetch(chemin).then((r) => r.text()).then((t) => (t === 'version-suivante' ? t : 'version-installee')), VERSION);
  expect(await version(page)).toBe('version-installee');

  // Partie en cours : un calcul joué.
  await page.getByRole('button', { name: 'Addition' }).click();
  await repondreJuste(page);
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeVisible();
  const enonce = await page.getByTestId('enonce').textContent();
  await page.evaluate(() => {
    window.__partieEnCours = true;
  });
  const navigations = [];
  const fenetres = [];
  page.on('framenavigated', (f) => f === page.mainFrame() && navigations.push(f.url()));
  page.on('dialog', (d) => fenetres.push(d.message()));
  context.on('page', (p) => fenetres.push(p.url()));

  // Publication de la version suivante, puis recherche de mise à jour (le navigateur la fait aussi seul) :
  // elle est téléchargée et installée en arrière-plan, puis attend.
  const marque = `self.addEventListener('fetch', (e) => e.request.url.endsWith('${VERSION}') && e.respondWith(new Response('version-suivante')));`;
  relais.publier(`${original}\n${marque}\n`);
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
  const enAttente = () => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.waiting?.state ?? null));
  await expect.poll(enAttente).toBe('installed');
  expect(relais.etat.telechargements).toBeGreaterThan(0);

  // Rien n'a interrompu la partie : même page, même calcul, même version aux commandes, aucune fenêtre.
  expect(await page.evaluate(() => window.__partieEnCours)).toBe(true);
  expect(navigations).toEqual([]);
  expect(fenetres).toEqual([]);
  await expect(page.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeVisible();
  await expect(page.getByTestId('enonce')).toHaveText(enonce);
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(actif.script);
  expect(await version(page)).toBe('version-installee');
  // Un rechargement demandé par l'utilisateur garde la partie, quelle que soit la version servie ensuite : selon le
  // moteur, la version en attente prend la main au rechargement (Firefox) ou au lancement suivant (Chromium, WebKit).
  await page.reload();
  await expect(page.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeVisible();
  await expect(page.getByTestId('enonce')).toHaveText(enonce);

  // Lancement suivant : l'application est fermée puis rouverte → la nouvelle version est aux commandes.
  await page.close();
  const relance = await context.newPage();
  await expect
    .poll(async () => {
      await relance.goto(relais.adresse());
      return version(relance);
    })
    .toBe('version-suivante');
  // la partie quittée est reprise au même calcul (aucune donnée perdue par la mise à jour)
  await relance.goto(relais.adresse('operation/addition'));
  await expect(relance.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeVisible();
  await expect(relance.getByTestId('enonce')).toHaveText(enonce);
});
