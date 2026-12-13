// Mise en page mesurée dans un vrai navigateur (jsdom ne calcule pas les tailles).
import { expect, test } from '@playwright/test';
import { deverrouillerParent, resultatAffiche, simulerApi, verifierMiseEnPage } from './outils.js';

const ECRANS = [
  { nom: 'téléphone 360 px', viewport: { width: 360, height: 640 } },
  { nom: 'tablette 768 px', viewport: { width: 768, height: 1024 } },
];

for (const { nom, viewport } of ECRANS) {
  test.describe(nom, () => {
    test.use({ viewport, hasTouch: true });

    test.beforeEach(async ({ page }) => {
      await simulerApi(page);
    });

    test('accueil : boutons ≥ 64 px, pas de défilement horizontal', async ({ page }) => {
      await page.goto('./');
      await expect(page.getByRole('button', { name: /Addition/ })).toBeVisible();
      await verifierMiseEnPage(page, 'accueil');
    });

    for (const operation of ['addition', 'soustraction', 'multiplication', 'division']) {
      test(`${operation} : énoncé, correction et fin de série`, async ({ page }) => {
        await page.goto(`./operation/${operation}`);
        await expect(page.getByTestId('enonce')).toBeVisible();
        await verifierMiseEnPage(page, `${operation} (énoncé)`);

        // Réponse à revoir : correction illustrée avec Réessayer / Suivant.
        const bonne = await resultatAffiche(page);
        const reponses = page.getByRole('group', { name: 'Réponses' }).getByRole('button');
        const textes = await reponses.allTextContents();
        await reponses.nth(textes.findIndex((t) => Number(t) !== bonne)).click();
        await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
        await verifierMiseEnPage(page, `${operation} (correction)`);

        await page.getByRole('button', { name: 'Suivant' }).click();
        for (let i = 1; i < 5; i++) {
          await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
          await page.getByRole('button', { name: 'Suivant' }).click();
        }
        await expect(page.getByRole('region', { name: 'Série terminée' })).toBeVisible();
        await verifierMiseEnPage(page, `${operation} (fin de série)`);
      });
    }

    test('mes progrès : pas de défilement horizontal', async ({ page }) => {
      await page.goto('./progression');
      await expect(page.getByTestId('progres-addition')).toBeVisible();
      await verifierMiseEnPage(page, 'mes progrès');
    });

    test('espace parent : question puis tableau', async ({ page }) => {
      await page.goto('./parent');
      await expect(page.getByTestId('question-controle')).toBeVisible();
      await verifierMiseEnPage(page, 'parent (question)');
      await deverrouillerParent(page);
      await expect(page.getByTestId('parent-addition')).toBeVisible();
      await verifierMiseEnPage(page, 'parent (tableau)');
    });
  });
}
