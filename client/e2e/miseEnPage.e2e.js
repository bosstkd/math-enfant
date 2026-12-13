// Mise en page mesurée dans un vrai navigateur (jsdom ne calcule pas les tailles).
import { expect, test } from '@playwright/test';
import { composerMontant, deverrouillerParent, montantBoutique, resultatAffiche, simulerApi, verifierMiseEnPage } from './outils.js';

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

        // Réponse à revoir : indice illustré (résultat caché) avec Réessayer / Solution, puis Suivant.
        const bonne = await resultatAffiche(page);
        const reponses = page.getByRole('group', { name: 'Réponses' }).getByRole('button');
        const textes = await reponses.allTextContents();
        await reponses.nth(textes.findIndex((t) => Number(t) !== bonne)).click();
        await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
        await expect(page.getByTestId('solution')).toHaveText(/= \?$/);
        await verifierMiseEnPage(page, `${operation} (indice)`);
        await page.getByRole('button', { name: 'Solution' }).click();
        await expect(page.getByTestId('solution')).toHaveText(new RegExp(`= ${bonne}$`));
        await verifierMiseEnPage(page, `${operation} (solution)`);

        await page.getByRole('button', { name: 'Suivant' }).click();
        for (let i = 1; i < 5; i++) {
          await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
          await page.getByRole('button', { name: 'Suivant' }).click();
        }
        await expect(page.getByRole('region', { name: 'Série terminée' })).toBeVisible();
        await verifierMiseEnPage(page, `${operation} (fin de série)`);
      });
    }

    for (const operation of ['multiplication', 'division', 'addition', 'soustraction']) {
      test(`${operation} niveau 3 : illustration compacte (dizaines/paquets), lisible sans défilement horizontal`, async ({ page }) => {
        await page.addInitScript((op) => {
          localStorage.setItem('maths-en-jouant.niveaux', JSON.stringify({ [op]: 3 }));
        }, operation);
        await page.goto(`./operation/${operation}`);
        await expect(page.getByRole('img', { name: 'Niveau 3 sur 3' })).toBeVisible();
        const bonne = await resultatAffiche(page);
        const reponses = page.getByRole('group', { name: 'Réponses' }).getByRole('button');
        const textes = await reponses.allTextContents();
        await reponses.nth(textes.findIndex((t) => Number(t) !== bonne)).click();
        const illustration = page.getByTestId('illustration');
        await expect(illustration).toBeVisible();
        const elements = await illustration.locator('.illustration__objet, .illustration__paquet').count();
        expect(elements).toBeLessThanOrEqual(24);
        const boite = await illustration.boundingBox();
        expect(boite.height, 'illustration plus haute que l’écran').toBeLessThanOrEqual(viewport.height * 0.6);
        await verifierMiseEnPage(page, `${operation} niveau 3 (indice)`);
      });
    }

    for (const operation of ['addition', 'soustraction']) {
      test(`petite boutique ${operation} : carte, achat, correction et fin de série`, async ({ page }) => {
        await page.goto(`./operation/${operation}`);
        await page.getByRole('button', { name: /Petite boutique/ }).click();
        await expect(page.getByTestId('argent-pour-jouer')).toBeVisible();
        await verifierMiseEnPage(page, `boutique ${operation} (énoncé)`);

        // Réponse à revoir (plateau avec beaucoup de pièces) : indice, puis solution.
        for (let i = 0; i < 12; i++) await page.getByRole('button', { name: 'Poser 1 €' }).click();
        await page.getByRole('button', { name: 'Poser 50 €' }).click();
        await verifierMiseEnPage(page, `boutique ${operation} (plateau rempli)`);
        await page.getByRole('button', { name: 'Valider' }).click();
        await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
        await verifierMiseEnPage(page, `boutique ${operation} (indice)`);
        await page.getByRole('button', { name: 'Solution' }).click();
        await page.getByRole('button', { name: 'Suivant' }).click();

        for (let i = 1; i < 5; i++) {
          await composerMontant(page, await montantBoutique(page));
          await page.getByRole('button', { name: 'Valider' }).click();
          await expect(page.getByRole('button', { name: 'Suivant' })).toBeVisible();
          await page.getByRole('button', { name: 'Suivant' }).click();
        }
        await expect(page.getByRole('region', { name: 'Série terminée' })).toBeVisible();
        await verifierMiseEnPage(page, `boutique ${operation} (fin de série)`);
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
