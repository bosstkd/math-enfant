// Parcours complet dans un vrai navigateur, sous le préfixe /test/les-maths-en-jouant/ :
// correction affichée, niveau adapté aux réponses, série enregistrée auprès de l'API.
import { expect, test } from '@playwright/test';
import { resultatAffiche, simulerApi } from './outils.js';

test.use({ viewport: { width: 360, height: 640 } });

test('5 bonnes réponses : correction, niveau 2 atteint et série envoyée à l’API', async ({ page }) => {
  const envois = await simulerApi(page);
  await page.goto('./');
  await page.getByRole('button', { name: /Addition/ }).click();
  await expect(page).toHaveURL(/\/test\/les-maths-en-jouant\/operation\/addition$/);
  await expect(page.getByRole('img', { name: 'Niveau 1 sur 3' })).toBeVisible();

  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: String(await resultatAffiche(page)), exact: true }).click();
    await expect(page.getByRole('region', { name: 'Correction' })).toBeVisible();
    await page.getByRole('button', { name: 'Suivant' }).click();
  }

  await expect(page.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeVisible();
  await expect.poll(() => envois.length).toBe(1);
  expect(envois[0].url).toMatch(/\/test\/les-maths-en-jouant\/api\/profils\/[0-9a-f-]{36}\/progression\/addition$/);
  expect(envois[0].corps).toMatchObject({ niveau: 2, serie: { niveau: 1, bonnes: 5 } });

  // Série suivante au niveau 2 : résultat de l'addition entre 10 et 30.
  await page.getByRole('button', { name: 'Continuer' }).click();
  const resultat = await resultatAffiche(page);
  expect(resultat).toBeGreaterThanOrEqual(10);
  expect(resultat).toBeLessThanOrEqual(30);
});
