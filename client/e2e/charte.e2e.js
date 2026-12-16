// Charte graphique de l'espace enfant (story #236), contrôlée dans un vrai navigateur : police Andika fournie avec
// l'application (aucune requête vers un site extérieur) et mouvement réduit respecté (aucune animation en cours).
// Tailles des zones touchables et débordement : verifierMiseEnPage (e2e/miseEnPage.e2e.js, 360 et 768 px).
import { expect, test } from '@playwright/test';
import { hasardAvecRetenue } from './hasard.js';
import { resultatAffiche, simulerApi, verifierMiseEnPage } from './outils.js';

// Un écran par partie de l'espace enfant (les écrans de correction sont couverts par le test du mouvement réduit).
const ECRANS_ENFANT = [
  ['accueil', './'],
  ['exercices', './operation/addition'],
  ['boutique', './operation/addition/boutique'],
  ['marché', './operation/addition/marche'],
  ['panier', './operation/multiplication/panier'],
  ['dizaines et unités', './dizaines'],
  ['album', './album'],
  ['tableau de progression', './progression'],
];

test.describe('charte graphique de l’espace enfant', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await simulerApi(page);
  });

  test('police Andika chargée depuis l’application, aucune requête vers un site extérieur', async ({ page, baseURL }) => {
    const origine = new URL(baseURL).origin;
    const exterieures = [];
    const polices = [];
    page.on('request', (requete) => {
      const url = new URL(requete.url());
      if (!['http:', 'https:'].includes(url.protocol)) return;
      if (url.origin !== origine) exterieures.push(requete.url());
      if (requete.resourceType() === 'font') polices.push(requete.url());
    });
    for (const [nom, chemin] of ECRANS_ENFANT) {
      await page.goto(chemin);
      await expect(page.locator('main'), nom).toBeVisible();
      const police = await page.evaluate(async () => {
        await document.fonts.ready;
        return {
          famille: getComputedStyle(document.querySelector('main')).fontFamily,
          chargee: [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Andika' && f.status === 'loaded'),
        };
      });
      expect(police.famille, `${nom} : police du thème`).toMatch(/^"?Andika"?,/);
      expect(police.chargee, `${nom} : police Andika chargée`).toBe(true);
    }
    expect(exterieures, 'requêtes vers un site extérieur').toEqual([]);
    expect(polices.length, 'fichier de police servi par l’application').toBeGreaterThan(0);
    // unicode-range : seul le jeu latin est téléchargé pour des écrans en français (les autres jeux d'Andika restent
    // fournis, chargés seulement si un de leurs caractères s'affiche).
    for (const url of polices) expect(url).toMatch(/andika-latin-(400|700)-normal[^/]*\.woff2$/);
  });

  test('mouvement réduit : aucune animation en cours (mascotte, correction animée), écrans inchangés', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Présentation par Pilou (mascotte qui salue) : image fixe.
    await page.goto('./dizaines');
    await expect(page.getByTestId('presentation')).toBeVisible();
    const enCours = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState !== 'finished').length);
    expect(await enCours(), 'présentation').toBe(0);
    // Correction avec retenue (barres et cubes animés d'ordinaire) : l'état final est affiché d'emblée.
    const { valeur } = hasardAvecRetenue('addition', 'regroupement');
    await page.addInitScript((v) => {
      Math.random = () => v;
    }, valeur);
    await page.goto('./operation/addition');
    const bonne = await resultatAffiche(page);
    const reponses = page.getByRole('group', { name: 'Réponses' }).getByRole('button');
    const textes = await reponses.allTextContents();
    await reponses.nth(textes.findIndex((t) => Number(t) !== bonne)).click();
    await expect(page.getByTestId('retenue')).toBeVisible();
    expect(await enCours(), 'correction avec retenue').toBe(0);
    await verifierMiseEnPage(page, 'correction (mouvement réduit)');
    // Bonne réponse (story #238) : Pilou content par simple changement d'image, aucun confetti.
    await page.getByRole('button', { name: 'Réessayer' }).click();
    await page.getByRole('group', { name: 'Réponses' }).getByRole('button', { name: String(bonne), exact: true }).click();
    await expect(page.getByTestId('mascotte')).toHaveAttribute('data-expression', 'contente');
    await expect(page.getByTestId('celebration')).toHaveCount(0);
    expect(await enCours(), 'bonne réponse').toBe(0);
  });
});
