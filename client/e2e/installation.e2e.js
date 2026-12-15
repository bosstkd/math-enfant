// Installation depuis le mode parent uniquement (story #245), sur les trois moteurs.
// Une invite beforeinstallprompt factice (même événement que Chromium, avec prompt() et userChoice) est envoyée au
// chargement : l'application doit l'intercepter (preventDefault) et la garder en attente. Dans l'espace enfant
// (accueil/carte, jeux, album, progrès), aucun élément d'installation ; dans le mode parent, le bouton n'apparaît
// qu'après le contrôle parental et déclenche l'invite ; sur iPhone/iPad, mode d'emploi ; sinon phrase simple.
import { expect, test } from '@playwright/test';
import { deverrouillerParent, simulerApi, verifierMiseEnPage } from './outils.js';

const LIBELLE = 'Installer l’application';
const UA_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

/** Envoie au chargement une invite factice ; le parent la refuse (« dismissed »). Compteur : window.__appelsInvite. */
async function inviteFactice(page) {
  await page.addInitScript(() => {
    window.__appelsInvite = 0;
    window.addEventListener('load', () => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      e.prompt = () => {
        window.__appelsInvite += 1;
        return Promise.resolve();
      };
      e.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' });
      window.__invite = e;
      window.dispatchEvent(e);
    });
  });
}

/** Navigateur sans invite (Firefox…) : toute vraie invite éventuelle est arrêtée avant l'application. */
async function sansInvite(page) {
  await page.addInitScript(() => {
    window.addEventListener('beforeinstallprompt', (e) => e.stopImmediatePropagation(), { capture: true });
  });
}

const etatInvite = (page) => page.evaluate(() => ({ envoyee: Boolean(window.__invite), interceptee: window.__invite?.defaultPrevented, appels: window.__appelsInvite }));

const ECRANS_ENFANT = [
  ['accueil (carte)', './', (page) => page.getByRole('button', { name: 'Addition' })],
  ['espace addition (jeux)', './operation/addition', (page) => page.getByTestId('enonce')],
  ['petite boutique', './operation/addition/boutique', (page) => page.getByRole('heading', { level: 1 })],
  ['dizaines et unités', './dizaines', (page) => page.getByRole('heading', { level: 1 })],
  ['mon album', './album', (page) => page.getByRole('heading', { name: 'Mon album' })],
  ['mes progrès', './progression', (page) => page.getByTestId('progres-addition')],
];

test.describe('installation', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });
  test.beforeEach(async ({ page }) => {
    await simulerApi(page);
  });

  test('espace enfant : invite interceptée et mise en attente, aucun bandeau ni bouton d’installation', async ({ page }) => {
    await inviteFactice(page);
    for (const [nom, chemin, repere] of ECRANS_ENFANT) {
      await page.goto(chemin);
      await expect(repere(page), nom).toBeVisible();
      await expect.poll(() => etatInvite(page), nom).toEqual({ envoyee: true, interceptee: true, appels: 0 });
      await expect(page.getByTestId('installation'), nom).toHaveCount(0);
      await expect(page.getByText(/install/i), nom).toHaveCount(0);
      await expect(page.getByRole('button', { name: /install/i }), nom).toHaveCount(0);
    }
  });

  for (const viewport of [{ width: 360, height: 640 }, { width: 768, height: 1024 }]) {
    test(`mode parent ${viewport.width} px : bouton absent avant le contrôle, présent après, invite déclenchée, toujours là après un refus`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await inviteFactice(page);
      await page.goto('./parent');
      await expect(page.getByTestId('question-controle')).toBeVisible();
      await expect.poll(() => etatInvite(page)).toMatchObject({ envoyee: true, interceptee: true });
      await expect(page.getByRole('button', { name: LIBELLE })).toHaveCount(0);
      await deverrouillerParent(page);
      const bouton = page.getByRole('button', { name: LIBELLE });
      await expect(bouton).toBeVisible();
      await bouton.scrollIntoViewIfNeeded();
      await verifierMiseEnPage(page, `parent (installer, ${viewport.width} px)`);
      await bouton.click();
      await expect.poll(() => etatInvite(page)).toMatchObject({ appels: 1 });
      await expect(bouton).toBeVisible();
      await bouton.click();
      await expect.poll(() => etatInvite(page)).toMatchObject({ appels: 2 });
    });
  }

  test('navigateur sans invite : phrase simple, sans bouton ni lien', async ({ page }) => {
    await sansInvite(page);
    await page.goto('./parent');
    await deverrouillerParent(page);
    const zone = page.getByTestId('installation');
    await expect(zone).toHaveText('Pour installer l’application, ouvrez-la avec Chrome ou Edge.');
    await expect(zone.locator('a, button')).toHaveCount(0);
    await verifierMiseEnPage(page, 'parent (autre navigateur)');
  });
});

test.describe('installation sur iPhone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, userAgent: UA_IPHONE });

  test('mode d’emploi illustré en 2 étapes (dessins locaux), seulement dans le mode parent', async ({ page }) => {
    await simulerApi(page);
    await sansInvite(page);
    await page.goto('./');
    await expect(page.getByRole('button', { name: 'Addition' })).toBeVisible();
    await expect(page.getByText(/Partager|écran d’accueil/)).toHaveCount(0);
    await page.goto('./parent');
    await expect(page.getByTestId('installation')).toHaveCount(0);
    await deverrouillerParent(page);
    const zone = page.getByTestId('installation');
    await expect(zone).toHaveAttribute('data-etat', 'ios');
    await expect(zone.getByRole('listitem')).toHaveCount(2);
    await expect(page.getByTestId('etape-partager')).toContainText('Partager');
    await expect(page.getByTestId('etape-partager').locator('svg[data-dessin=partager]')).toBeVisible();
    await expect(page.getByTestId('etape-ecran-accueil')).toContainText('Sur l’écran d’accueil');
    await expect(page.getByTestId('etape-ecran-accueil').locator('svg[data-dessin=ecran-accueil]')).toBeVisible();
    await expect(zone.locator('a, img, button')).toHaveCount(0);
    await verifierMiseEnPage(page, 'parent (mode d’emploi iPhone)');
  });
});
