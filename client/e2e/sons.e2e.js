// Effets sonores (story #231) dans de vrais moteurs (Chromium ≈ Chrome Android, WebKit ≈ Safari iOS, Firefox) :
// aucun contexte audio ni son avant le premier toucher, sons joués ensuite, aucune erreur en console,
// fichiers servis sous le préfixe (aucune adresse externe).
// Web Audio est observé par un script injecté : chaque son lu est reconnu à sa durée (toutes différentes).
import { expect, test } from '@playwright/test';
import { resultatAffiche, simulerApi, verifierMiseEnPage } from './outils.js';

test.use({ viewport: { width: 360, height: 640 } });

// Durées des 8 sons (scripts/generer-sons.mjs ; bravo, caisse et fanfare portent les clochettes des confettis).
const DUREES = { bravo: 0.85, encourage: 0.5, clic: 0.06, piece: 0.45, caisse: 1.0, fanfare: 1.3, mascotte: 0.7, saut: 0.35 };
const nomDuree = (d) => Object.keys(DUREES).find((n) => Math.abs(DUREES[n] - d) < 0.02) ?? (d < 0.01 ? 'vide' : `?${d}`);

function espionAudio() {
  window.__sons = { contextes: 0, lectures: [], decodes: 0 };
  const Classe = window.AudioContext ?? window.webkitAudioContext;
  if (!Classe) return;
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    window.__sons.lectures.push(this.buffer ? this.buffer.duration : -1);
    return start.apply(this, args);
  };
  class Espion extends Classe {
    constructor(...args) {
      super(...args);
      window.__sons.contextes += 1;
      const decoder = this.decodeAudioData.bind(this);
      this.decodeAudioData = (brut, ok, ko) =>
        decoder(
          brut,
          (t) => {
            window.__sons.decodes += 1;
            ok?.(t);
          },
          ko,
        );
    }
  }
  window.AudioContext = Espion;
  if (window.webkitAudioContext) window.webkitAudioContext = Espion;
}

test('aucun son avant le premier toucher, puis sons de la correction, sans erreur en console', async ({ page }, testInfo) => {
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => {
    // API simulée hors ligne : ses requêtes refusées sont attendues.
    if (m.type() === 'error' && !/\/api\//.test(m.location().url)) erreurs.push(m.text());
  });
  const fichiers = [];
  page.on('request', (r) => {
    if (/\.wav(\?|$)|^data:audio/.test(r.url())) fichiers.push(r.url());
  });
  await simulerApi(page);
  await page.addInitScript(espionAudio);
  await page.goto('./');
  await expect(page.getByRole('button', { name: /Addition/ })).toBeVisible();

  const avant = await page.evaluate(() => window.__sons);
  expect(avant.contextes).toBe(0); // rien n'est créé avant le premier toucher
  expect(avant.lectures).toEqual([]);

  await page.getByRole('button', { name: /Addition/ }).click();
  await expect.poll(() => page.evaluate(() => window.__sons.contextes)).toBe(1);
  // Les 8 sons sont décodés après ce premier toucher. Seul le WebKit local contourné (sans GStreamer) ne décode
  // jamais : la lecture n'y est pas vérifiable (annotation), le reste du test s'applique.
  let decodes = true;
  try {
    await expect.poll(() => page.evaluate(() => window.__sons.decodes)).toBe(Object.keys(DUREES).length);
  } catch (e) {
    if (testInfo.project.name !== 'webkit') throw e;
    decodes = false;
    testInfo.annotations.push({ type: 'limite', description: 'décodage audio indisponible dans ce WebKit : lecture non vérifiée' });
  }

  // Bonne réponse : son joyeux (dès que les sons sont décodés).
  await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
  await expect(page.getByRole('region', { name: 'Correction' })).toBeVisible();
  const lectures = async () => (await page.evaluate(() => window.__sons.lectures)).map(nomDuree);
  const joueApres = await lectures();
  expect(joueApres[0]).toBe('vide'); // tampon de déverrouillage (Safari iOS)
  await page.getByRole('button', { name: 'Suivant' }).click();
  const enonce = await resultatAffiche(page);
  const avantReponse = (await lectures()).length;
  await page.getByRole('button', { name: String(enonce), exact: true }).click();
  // Célébration de Pilou (story #238) : confettis sur un calque sans pointeur. Story #242 : un seul son pour la
  // bonne réponse (bravo, clochettes de la fête comprises), plus aucun second son superposé.
  await expect(page.getByTestId('celebration')).toBeAttached();
  expect(await page.getByTestId('celebration').evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
  if (decodes) {
    await expect.poll(async () => (await lectures()).slice(avantReponse)).toEqual(['bravo']);
    expect((await lectures()).filter((n) => !['vide', 'clic', 'bravo'].includes(n))).toEqual([]);
  }
  expect((await lectures()).every((n) => n in DUREES || n === 'vide')).toBe(true);

  // Pilou touché : son de la mascotte et salut animé.
  await page.getByRole('img', { name: 'Pilou, la mascotte hibou' }).click();
  await expect(page.getByTestId('mascotte')).toHaveClass(/mascotte--coucou/);
  if (decodes) await expect.poll(lectures).toContain('mascotte');

  // Fichiers servis par l'application elle-même, sous le préfixe.
  for (const url of fichiers) expect(url).toMatch(/^data:audio\/wav|\/test\/les-maths-en-jouant\/assets\/\w+-[\w-]+\.wav$/);
  expect(erreurs).toEqual([]);
});

// Bouton son (story #232) : gros bouton visible, choix de l'enfant gardé après rechargement, aucun son quand il
// est coupé ; réglage « Sons » du parent coupé → bouton bloqué avec cadenas, toujours visible.
test('bouton son : coupé par l’enfant (gardé au rechargement, aucun son), bloqué par le parent', async ({ page }) => {
  await simulerApi(page);
  await page.addInitScript(espionAudio);
  await page.goto('./');
  const bouton = page.getByTestId('bouton-son');
  await expect(bouton).toHaveAccessibleName('Son actif');
  const taille = await bouton.boundingBox();
  expect(taille.width).toBeGreaterThanOrEqual(48);
  expect(taille.height).toBeGreaterThanOrEqual(48);

  await bouton.click();
  await expect(bouton).toHaveAccessibleName('Son coupé');
  await page.getByRole('button', { name: /Addition/ }).click();
  await expect(page.getByTestId('bouton-son')).toBeVisible();
  await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
  await expect(page.getByRole('region', { name: 'Correction' })).toBeVisible();
  const lectures = (await page.evaluate(() => window.__sons.lectures)).map(nomDuree);
  expect(lectures.filter((n) => n !== 'vide')).toEqual([]);

  await page.reload();
  await expect(page.getByTestId('bouton-son')).toHaveAccessibleName('Son coupé');

  await page.evaluate(() =>
    localStorage.setItem('maths-en-jouant.reglages', JSON.stringify({ operationsActives: ['addition'], sons: false, version: 99 })),
  );
  await page.goto('./album');
  const bloque = page.getByTestId('bouton-son');
  await expect(bloque).toBeDisabled();
  await expect(bloque).toHaveAttribute('data-etat', 'coupe');
  await expect(bloque.locator('[data-dessin="cadenas"]')).toBeAttached();
});

// Bouton son (story #235) : la bande du haut ne défile pas ; seul le contenu défile, dans son cadre. Le bouton reste à
// portée en bas d'une page longue (jeu long compris) sans être posé sur un élément, ni fixe ni collant.
test('bouton son : toujours à portée après défilement, aucun élément masqué', async ({ page }) => {
  await simulerApi(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('./album');
  const bouton = page.getByTestId('bouton-son');
  const avant = await bouton.boundingBox();
  const defilement = await page.evaluate(() => {
    const cadre = document.querySelector('.espace-enfant__contenu');
    cadre.scrollTo(0, cadre.scrollHeight);
    return { cadre: cadre.scrollTop, fenetre: window.scrollY };
  });
  expect(defilement.cadre, 'l’album doit défiler à 360 px').toBeGreaterThan(0);
  expect(defilement.fenetre, 'la fenêtre elle-même ne défile pas').toBe(0);
  // Le bouton n'a pas bougé et reste touchable : il coupe le son depuis le bas de l'album.
  expect(await bouton.boundingBox()).toEqual(avant);
  await bouton.click();
  await expect(bouton).toHaveAttribute('data-etat', 'coupe');
  // Sous le bouton : le bouton lui-même, jamais un élément de la page remonté sous lui.
  const sousLeBouton = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.bouton-son') !== null,
    { x: avant.x + avant.width / 2, y: avant.y + avant.height / 2 });
  expect(sousLeBouton).toBe(true);
  // Un autocollant du bas de l'album est visible au-dessous de la bande, jamais sous elle.
  const dernier = page.locator('[data-testid^="autocollant-"]').last();
  await expect(dernier).toBeInViewport();
  expect((await dernier.boundingBox()).y).toBeGreaterThanOrEqual(avant.y + avant.height);
  await verifierMiseEnPage(page, 'album défilé');
});
